const DAILY_DRIP = 150;
const STARTING_BALANCE = 600;
const BURN_RATE = 0.1;
const CREATION_BONUS = 20;
const ENGAGEMENT_BONUS = 40;
const SETTLEMENT_BONUS = 15;
const ENGAGEMENT_WAGER_TARGET = 3;
const MARKET_SEED_NAME = "Market seed";

function toDayKey(date = new Date()) {
	return date.toISOString().slice(0, 10);
}

function previousDayKey(date = new Date()) {
	const previous = new Date(date);
	previous.setUTCDate(previous.getUTCDate() - 1);
	return toDayKey(previous);
}

function getDisplayName(user) {
	return user.getString("display_name") || user.getString("email").split("@")[0] || "Player";
}

function requireAuth(e) {
	if (!e.auth) {
		throw new UnauthorizedError("Sign in first.");
	}

	return e.auth;
}

function parsePositiveInteger(value, label) {
	const amount = Number(value);

	if (!Number.isFinite(amount) || amount < 0 || !Number.isInteger(amount)) {
		throw new BadRequestError(`${label} must be a whole number.`);
	}

	return amount;
}

function parseNonEmptyText(value, label, maxLength = 500) {
	const text = String(value || "").trim();

	if (!text) {
		throw new BadRequestError(`${label} is required.`);
	}

	if (text.length > maxLength) {
		throw new BadRequestError(`${label} is too long.`);
	}

	return text;
}

function calculateBurn(amount) {
	const burned = Math.round(amount * BURN_RATE);
	return {
		burned,
		distributable: amount - burned,
	};
}

function findRecordById(app, collectionName, recordId, missingMessage) {
	const record = app.findRecordById(collectionName, recordId);

	if (!record) {
		throw new NotFoundError(missingMessage);
	}

	return record;
}

function saveRecord(app, record) {
	app.save(record);
	return record;
}

function buildSeedWager(app, betId, optionId, amount) {
	const wagers = app.findCollectionByNameOrId("wagers");
	const wager = new Record(wagers);

	wager.set("bet_id", betId);
	wager.set("option_id", optionId);
	wager.set("bettor_name", MARKET_SEED_NAME);
	wager.set("amount", amount);
	wager.set("is_seed", true);

	return saveRecord(app, wager);
}

function countCommunityWagers(app, betId, creatorId) {
	return app.findRecordsByFilter(
		"wagers",
		`bet_id = "${betId}" && is_seed = false && bettor_id != "${creatorId}"`,
		"-created",
		500,
		0,
	).length;
}

function listWinningWagers(app, betId, optionId) {
	return app.findRecordsByFilter(
		"wagers",
		`bet_id = "${betId}" && option_id = "${optionId}" && is_seed = false`,
		"created",
		500,
		0,
	);
}

routerAdd(
	"POST",
	"/api/betweiss/claim-daily-drip",
	(e) => {
		const auth = requireAuth(e);

		return e.app.runInTransaction((txApp) => {
			const user = findRecordById(txApp, "users", auth.id, "User not found.");
			const dailyClaims = txApp.findCollectionByNameOrId("daily_claims");
			const today = toDayKey(new Date());
			const existing = txApp.findRecordsByFilter(
				"daily_claims",
				`user_id = "${user.id}" && claim_day = "${today}"`,
				"-created",
				1,
				0,
			);

			if (existing.length > 0) {
				throw new BadRequestError("You already claimed today.");
			}

			const previousClaim = user.getString("last_claim_day");
			const claimedYesterday = Boolean(previousClaim) && previousClaim === previousDayKey(new Date());
			const nextStreak = claimedYesterday ? user.getInt("claim_streak") + 1 : 1;

			user.set("wallet_balance", user.getInt("wallet_balance") + DAILY_DRIP);
			user.set("total_claimed", user.getInt("total_claimed") + DAILY_DRIP);
			user.set("last_claim_day", today);
			user.set("claim_streak", nextStreak);
			user.set("best_claim_streak", Math.max(user.getInt("best_claim_streak"), nextStreak));
			saveRecord(txApp, user);

			const claim = new Record(dailyClaims);
			claim.set("user_id", user.id);
			claim.set("claim_day", today);
			claim.set("amount", DAILY_DRIP);
			saveRecord(txApp, claim);

			return e.json(200, {
				message: `Claimed ${DAILY_DRIP} spark tokens.`,
			});
		});
	},
	$apis.requireAuth(),
);

routerAdd(
	"POST",
	"/api/betweiss/create-bet",
	(e) => {
		const auth = requireAuth(e);
		const data = new DynamicModel({
			title: "",
			category: "",
			description: "",
			optionA: "",
			optionB: "",
			closeDate: "",
			seedAmount: 0,
		});

		e.bindBody(data);

		const title = parseNonEmptyText(data.title, "Title", 140);
		const category = parseNonEmptyText(data.category, "Category", 60);
		const description = parseNonEmptyText(data.description, "Description", 1000);
		const optionA = parseNonEmptyText(data.optionA, "Option A", 120);
		const optionB = parseNonEmptyText(data.optionB, "Option B", 120);
		const closeDate = parseNonEmptyText(data.closeDate, "Close date", 32);
		const seedAmount = parsePositiveInteger(data.seedAmount, "Seed amount");

		if (optionA.toLowerCase() === optionB.toLowerCase()) {
			throw new BadRequestError("Options must be distinct.");
		}

		return e.app.runInTransaction((txApp) => {
			const user = findRecordById(txApp, "users", auth.id, "User not found.");
			const balance = user.getInt("wallet_balance");

			if (seedAmount > balance) {
				throw new BadRequestError("Not enough wallet balance for that starter pot.");
			}

			const bets = txApp.findCollectionByNameOrId("bets");
			const betOptions = txApp.findCollectionByNameOrId("bet_options");
			const firstSeed = Math.ceil(seedAmount / 2);
			const secondSeed = Math.floor(seedAmount / 2);

			user.set("wallet_balance", balance - seedAmount + CREATION_BONUS);
			saveRecord(txApp, user);

			const bet = new Record(bets);
			bet.set("title", title);
			bet.set("category", category);
			bet.set("description", description);
			bet.set("creator_id", user.id);
			bet.set("creator_name", getDisplayName(user));
			bet.set("close_time", new Date(`${closeDate}T18:00:00.000Z`).toISOString());
			bet.set("creator_seed_amount", seedAmount);
			bet.set("burned_on_settlement", 0);
			bet.set("creation_bonus_awarded", true);
			bet.set("engagement_bonus_awarded", false);
			bet.set("settlement_bonus_awarded", false);
			bet.set("seed_refund_awarded", false);
			saveRecord(txApp, bet);

			const firstOption = new Record(betOptions);
			firstOption.set("bet_id", bet.id);
			firstOption.set("name", optionA);
			firstOption.set("total_staked", firstSeed);
			saveRecord(txApp, firstOption);

			const secondOption = new Record(betOptions);
			secondOption.set("bet_id", bet.id);
			secondOption.set("name", optionB);
			secondOption.set("total_staked", secondSeed);
			saveRecord(txApp, secondOption);

			if (firstSeed > 0) {
				buildSeedWager(txApp, bet.id, firstOption.id, firstSeed);
			}

			if (secondSeed > 0) {
				buildSeedWager(txApp, bet.id, secondOption.id, secondSeed);
			}

			return e.json(200, {
				message: `Bet "${title}" is live. You earned ${CREATION_BONUS} creator tokens.`,
			});
		});
	},
	$apis.requireAuth(),
);

routerAdd(
	"POST",
	"/api/betweiss/place-wager",
	(e) => {
		const auth = requireAuth(e);
		const data = new DynamicModel({
			betId: "",
			optionId: "",
			amount: 0,
		});

		e.bindBody(data);

		const betId = parseNonEmptyText(data.betId, "Bet id", 32);
		const optionId = parseNonEmptyText(data.optionId, "Option id", 32);
		const amount = parsePositiveInteger(data.amount, "Wager amount");

		if (amount < 10) {
			throw new BadRequestError("Minimum playful conviction is 10 tokens.");
		}

		return e.app.runInTransaction((txApp) => {
			const user = findRecordById(txApp, "users", auth.id, "User not found.");
			const bet = findRecordById(txApp, "bets", betId, "That bet slipped away before your wager landed.");
			const option = findRecordById(txApp, "bet_options", optionId, "That outcome is missing.");
			const balance = user.getInt("wallet_balance");

			if (option.getString("bet_id") !== bet.id) {
				throw new BadRequestError("That option does not belong to this bet.");
			}

			if (new Date(bet.getString("close_time")).getTime() < Date.now()) {
				throw new BadRequestError("This market is closed.");
			}

			if (bet.getString("resolved_at")) {
				throw new BadRequestError("This market has already been settled.");
			}

			if (bet.getString("creator_id") === user.id) {
				throw new BadRequestError("Creators can't bet on their own market.");
			}

			if (amount > balance) {
				throw new BadRequestError("You don't have enough tokens for that move.");
			}

			const wagers = txApp.findCollectionByNameOrId("wagers");
			const wager = new Record(wagers);

			user.set("wallet_balance", balance - amount);
			saveRecord(txApp, user);

			option.set("total_staked", option.getInt("total_staked") + amount);
			saveRecord(txApp, option);

			wager.set("bet_id", bet.id);
			wager.set("option_id", option.id);
			wager.set("bettor_id", user.id);
			wager.set("bettor_name", getDisplayName(user));
			wager.set("amount", amount);
			wager.set("is_seed", false);
			saveRecord(txApp, wager);

			let creatorBonus = 0;

			if (!bet.getBool("engagement_bonus_awarded")) {
				const communityWagers = countCommunityWagers(txApp, bet.id, bet.getString("creator_id"));

				if (communityWagers >= ENGAGEMENT_WAGER_TARGET) {
					const creator = findRecordById(
						txApp,
						"users",
						bet.getString("creator_id"),
						"Creator account is missing.",
					);

					bet.set("engagement_bonus_awarded", true);
					saveRecord(txApp, bet);

					creatorBonus = ENGAGEMENT_BONUS;
					creator.set("wallet_balance", creator.getInt("wallet_balance") + creatorBonus);
					saveRecord(txApp, creator);
				}
			}

			return e.json(200, {
				optionName: option.getString("name"),
				creatorBonus,
				message:
					creatorBonus > 0
						? `You backed "${option.getString("name")}" and unlocked the creator engagement bonus.`
						: `You backed "${option.getString("name")}".`,
			});
		});
	},
	$apis.requireAuth(),
);

routerAdd(
	"POST",
	"/api/betweiss/settle-bet",
	(e) => {
		const auth = requireAuth(e);
		const data = new DynamicModel({
			betId: "",
			optionId: "",
		});

		e.bindBody(data);

		const betId = parseNonEmptyText(data.betId, "Bet id", 32);
		const optionId = parseNonEmptyText(data.optionId, "Option id", 32);

		return e.app.runInTransaction((txApp) => {
			const creator = findRecordById(txApp, "users", auth.id, "User not found.");
			const bet = findRecordById(txApp, "bets", betId, "That market vanished before it could be settled.");
			const option = findRecordById(txApp, "bet_options", optionId, "That outcome is missing.");

			if (bet.getString("creator_id") !== creator.id) {
				throw new BadRequestError("Only the creator can settle this market.");
			}

			if (option.getString("bet_id") !== bet.id) {
				throw new BadRequestError("That option does not belong to this bet.");
			}

			if (new Date(bet.getString("close_time")).getTime() >= Date.now()) {
				throw new BadRequestError("This market is still open.");
			}

			if (bet.getString("resolved_at")) {
				throw new BadRequestError("This market has already been settled.");
			}

			const options = txApp.findRecordsByFilter("bet_options", `bet_id = "${bet.id}"`, "created", 20, 0);
			const totalPool = options.reduce((sum, entry) => sum + entry.getInt("total_staked"), 0);
			const { burned, distributable } = calculateBurn(totalPool);
			const winningWagers = listWinningWagers(txApp, bet.id, option.id);
			const totalWinningStake = winningWagers.reduce((sum, entry) => sum + entry.getInt("amount"), 0);
			let payoutRecipients = 0;

			for (const wager of winningWagers) {
				const bettorId = wager.getString("bettor_id");

				if (!bettorId) {
					continue;
				}

				const payout =
					totalWinningStake > 0
						? Math.round((wager.getInt("amount") / totalWinningStake) * distributable)
						: 0;
				const winner = findRecordById(txApp, "users", bettorId, "Winning bettor account is missing.");

				winner.set("wallet_balance", winner.getInt("wallet_balance") + payout);
				saveRecord(txApp, winner);
				payoutRecipients += 1;
			}

			bet.set("resolved_option", option.id);
			bet.set("resolved_at", new Date().toISOString());
			bet.set("burned_on_settlement", burned);

			let settlementBonus = 0;
			let seedRefund = 0;

			if (!bet.getBool("settlement_bonus_awarded")) {
				settlementBonus = SETTLEMENT_BONUS;
				bet.set("settlement_bonus_awarded", true);
				creator.set("wallet_balance", creator.getInt("wallet_balance") + settlementBonus);
			}

			if (bet.getBool("engagement_bonus_awarded") && !bet.getBool("seed_refund_awarded")) {
				seedRefund = bet.getInt("creator_seed_amount");
				bet.set("seed_refund_awarded", true);
				creator.set("wallet_balance", creator.getInt("wallet_balance") + seedRefund);
			}

			creator.set("total_burned", creator.getInt("total_burned") + burned);
			saveRecord(txApp, creator);
			saveRecord(txApp, bet);

			return e.json(200, {
				optionName: option.getString("name"),
				burned,
				settlementBonus,
				seedRefund,
				payoutRecipients,
				message: `Settled "${option.getString("name")}" and paid out ${payoutRecipients} winner${payoutRecipients === 1 ? "" : "s"}.`,
			});
		});
	},
	$apis.requireAuth(),
);
