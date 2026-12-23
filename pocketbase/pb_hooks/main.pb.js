// Sign-up is open to clients, so the server sets the game fields itself and
// ignores whatever the request sent. Keep in sync with STARTING_BALANCE in
// src/lib/market.ts.
onRecordCreateRequest((e) => {
	if (!e.hasSuperuserAuth()) {
		const startingBalance = 600;

		e.record.set("wallet_balance", startingBalance);
		e.record.set("total_claimed", startingBalance);
		e.record.set("total_burned", 0);
		e.record.set("last_claim_day", "");
		e.record.set("claim_streak", 0);
		e.record.set("best_claim_streak", 0);
	}

	e.next();
}, "users");

routerAdd(
	"POST",
	"/api/betweiss/claim-daily-drip",
	(e) => {
		try {
			const auth = e.auth;
			const dailyDrip = 150;

			if (!auth) {
				throw new UnauthorizedError("Sign in first.");
			}

			e.app.runInTransaction((txApp) => {
				const user = txApp.findRecordById("users", auth.id);
				const dailyClaims = txApp.findCollectionByNameOrId("daily_claims");
				const today = new Date().toISOString().slice(0, 10);
				const claimedAt = new Date().toISOString();
				const existing = txApp.findRecordsByFilter(
					"daily_claims",
					`user_id = "${user.id}" && claim_day = "${today}"`,
					"",
					1,
					0,
				);

				if (existing.length > 0) {
					throw new BadRequestError("You already claimed today.");
				}

				const previousClaim = user.getString("last_claim_day");
				const previous = new Date();
				previous.setUTCDate(previous.getUTCDate() - 1);
				const claimedYesterday =
					Boolean(previousClaim) && previousClaim === previous.toISOString().slice(0, 10);
				const nextStreak = claimedYesterday ? user.getInt("claim_streak") + 1 : 1;

				user.set("wallet_balance", user.getInt("wallet_balance") + dailyDrip);
				user.set("total_claimed", user.getInt("total_claimed") + dailyDrip);
				user.set("last_claim_day", today);
				user.set("claim_streak", nextStreak);
				user.set("best_claim_streak", Math.max(user.getInt("best_claim_streak"), nextStreak));
				txApp.save(user);

				const claim = new Record(dailyClaims);
				claim.set("user_id", user.id);
				claim.set("claim_day", today);
				claim.set("amount", dailyDrip);
				claim.set("created_at", claimedAt);
				txApp.save(claim);
			});

			return e.json(200, {
				message: `Claimed ${dailyDrip} spark tokens.`,
			});
		} catch (error) {
			console.log("[betweiss] claim-daily-drip failed:", error);
			if (error && typeof error === "object" && "status" in error && "message" in error) {
				throw error;
			}

			throw new BadRequestError(
				error instanceof Error ? error.message : "Something went wrong while processing your request.",
			);
		}
	},
	$apis.requireAuth(),
);

routerAdd(
	"GET",
	"/api/betweiss/leaderboard/monthly",
	(e) => {
		try {
			const auth = e.auth;

			if (!auth) {
				throw new UnauthorizedError("Sign in first.");
			}

			const monthParam = String(e.requestInfo().query.month || "").trim();
			const now = new Date();
			const currentMonthKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
			const selectedMonthKey = monthParam || currentMonthKey;
			const monthMatch = /^(\d{4})-(\d{2})$/.exec(selectedMonthKey);

			if (!monthMatch) {
				throw new BadRequestError("Month must use YYYY-MM.");
			}

			const monthYear = Number(monthMatch[1]);
			const monthIndex = Number(monthMatch[2]) - 1;

			if (monthIndex < 0 || monthIndex > 11) {
				throw new BadRequestError("Month must use YYYY-MM.");
			}

			const monthStart = new Date(Date.UTC(monthYear, monthIndex, 1, 0, 0, 0, 0));
			const monthEnd = new Date(Date.UTC(monthYear, monthIndex + 1, 1, 0, 0, 0, 0));
			const parseDate = (value) => {
				if (!value) {
					return null;
				}

				const parsed = new Date(value);
				return Number.isNaN(parsed.getTime()) ? null : parsed;
			};
			const isWithinWindow = (value) => {
				const parsed = parseDate(value);

				if (!parsed) {
					return false;
				}

				const time = parsed.getTime();
				return time >= monthStart.getTime() && time < monthEnd.getTime();
			};
			const getRecordDisplayName = (record) => {
				const displayName = record.getString("display_name");
				if (displayName) {
					return displayName;
				}

				const email = record.getString("email");
				return email ? email.split("@")[0] : "Player";
			};
			const getLeaderboardBucket = (buckets, userId, displayName) => {
				let bucket = buckets[userId];

				if (!bucket) {
					bucket = {
						userId,
						displayName,
						totalEarned: 0,
						dailyClaims: 0,
						rewardsAndRefunds: 0,
						winnings: 0,
					};
					buckets[userId] = bucket;
				}

				return bucket;
			};

			const users = e.app.findRecordsByFilter("users", "", "", 500, 0);
			const bets = e.app.findRecordsByFilter("bets", "", "", 1000, 0);
			const options = e.app.findRecordsByFilter("bet_options", "", "", 2000, 0);
			const wagers = e.app.findRecordsByFilter("wagers", "", "", 5000, 0);
			const dailyClaims = e.app.findRecordsByFilter("daily_claims", "", "", 5000, 0);
			const buckets = {};
			const optionsByBetId = {};
			const wagersByBetId = {};

			for (const user of users) {
				getLeaderboardBucket(buckets, user.id, getRecordDisplayName(user));
			}

			for (const option of options) {
				const betId = option.getString("bet_id");
				if (!optionsByBetId[betId]) {
					optionsByBetId[betId] = [];
				}

				optionsByBetId[betId].push(option);
			}

			for (const wager of wagers) {
				const betId = wager.getString("bet_id");
				if (!wagersByBetId[betId]) {
					wagersByBetId[betId] = [];
				}

				wagersByBetId[betId].push(wager);
			}

			for (const claim of dailyClaims) {
				if (!isWithinWindow(claim.getString("created_at") || claim.created)) {
					continue;
				}

				const userId = claim.getString("user_id");
				if (!userId || !buckets[userId]) {
					continue;
				}

				const bucket = buckets[userId];
				const amount = claim.getInt("amount");
				bucket.dailyClaims += amount;
				bucket.totalEarned += amount;
			}

			for (const bet of bets) {
				const creatorId = bet.getString("creator_id");
				if (!creatorId || !buckets[creatorId]) {
					continue;
				}

				const creatorBucket = buckets[creatorId];
				const betWagers = wagersByBetId[bet.id] || [];
				const betOptions = optionsByBetId[bet.id] || [];

				if (bet.getBool("creation_bonus_awarded") && isWithinWindow(bet.getString("created_at") || bet.created)) {
					creatorBucket.rewardsAndRefunds += 20;
					creatorBucket.totalEarned += 20;
				}

				if (bet.getBool("engagement_bonus_awarded")) {
					const communityWagers = betWagers
						.filter((wager) => !wager.getBool("is_seed") && wager.getString("bettor_id") !== creatorId)
						.sort((left, right) => {
							return new Date(left.getString("created_at") || left.created).getTime() - new Date(right.getString("created_at") || right.created).getTime();
						});

					if (communityWagers.length >= 3) {
						const unlockWager = communityWagers[2];
						if (isWithinWindow(unlockWager.getString("created_at") || unlockWager.created)) {
							creatorBucket.rewardsAndRefunds += 40;
							creatorBucket.totalEarned += 40;
						}
					}
				}

				if (isWithinWindow(bet.getString("resolved_at"))) {
					if (bet.getBool("settlement_bonus_awarded")) {
						creatorBucket.rewardsAndRefunds += 15;
						creatorBucket.totalEarned += 15;
					}

					if (bet.getBool("seed_refund_awarded")) {
						const refund = bet.getInt("creator_seed_amount");
						creatorBucket.rewardsAndRefunds += refund;
						creatorBucket.totalEarned += refund;
					}

					const resolvedOptionId = bet.getString("resolved_option");
					const totalPool = betOptions.reduce((sum, option) => sum + option.getInt("total_staked"), 0);
					const burned = Math.round(totalPool * 0.1);
					const distributable = totalPool - burned;
					const winningWagers = betWagers.filter((wager) => {
						return (
							!wager.getBool("is_seed") &&
							wager.getString("option_id") === resolvedOptionId &&
							Boolean(wager.getString("bettor_id"))
						);
					});
					const totalWinningStake = winningWagers.reduce((sum, wager) => sum + wager.getInt("amount"), 0);

					for (const wager of winningWagers) {
						const bettorId = wager.getString("bettor_id");
						if (!bettorId || !buckets[bettorId]) {
							continue;
						}

						const payout =
							totalWinningStake > 0
								? Math.round((wager.getInt("amount") / totalWinningStake) * distributable)
								: 0;

						buckets[bettorId].winnings += payout;
						buckets[bettorId].totalEarned += payout;
					}
				}
			}

			const entries = Object.values(buckets)
				.sort((left, right) => {
					if (right.totalEarned !== left.totalEarned) {
						return right.totalEarned - left.totalEarned;
					}

					return left.displayName.localeCompare(right.displayName);
				});

			return e.json(200, {
				monthStart: monthStart.toISOString(),
				monthEnd: monthEnd.toISOString(),
				entries,
			});
		} catch (error) {
			console.log("[betweiss] monthly leaderboard failed:", error);
			if (error && typeof error === "object" && "status" in error && "message" in error) {
				throw error;
			}

			throw new BadRequestError(
				error instanceof Error ? error.message : "Something went wrong while processing your request.",
			);
		}
	},
	$apis.requireAuth(),
);

routerAdd(
	"GET",
	"/api/betweiss/leaderboard/months",
	(e) => {
		try {
			const auth = e.auth;

			if (!auth) {
				throw new UnauthorizedError("Sign in first.");
			}

			const monthMap = {};
			const now = new Date();
			const currentMonthKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
			const monthNames = [
				"January",
				"February",
				"March",
				"April",
				"May",
				"June",
				"July",
				"August",
				"September",
				"October",
				"November",
				"December",
			];
			const getMonthKey = (value) => {
				if (!value) {
					return "";
				}

				const parsed = new Date(value);
				if (Number.isNaN(parsed.getTime())) {
					return "";
				}

				return `${parsed.getUTCFullYear()}-${String(parsed.getUTCMonth() + 1).padStart(2, "0")}`;
			};
			const getMonthLabel = (monthKey) => {
				const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
				if (!match) {
					return monthKey;
				}

				const year = Number(match[1]);
				const monthIndex = Number(match[2]) - 1;
				return `${monthNames[monthIndex]} ${year}`;
			};
			const addMonth = (value) => {
				const monthKey = getMonthKey(value);
				if (!monthKey || monthKey === currentMonthKey) {
					return;
				}

				monthMap[monthKey] = true;
			};

			const bets = e.app.findRecordsByFilter("bets", "", "", 1000, 0);
			const wagers = e.app.findRecordsByFilter("wagers", "", "", 5000, 0);
			const dailyClaims = e.app.findRecordsByFilter("daily_claims", "", "", 5000, 0);

			for (const claim of dailyClaims) {
				addMonth(claim.getString("created_at") || claim.created);
			}

			for (const wager of wagers) {
				addMonth(wager.getString("created_at") || wager.created);
			}

			for (const bet of bets) {
				addMonth(bet.getString("created_at") || bet.created);
				addMonth(bet.getString("resolved_at"));
			}

			const months = Object.keys(monthMap)
				.sort((left, right) => right.localeCompare(left))
				.map((value) => ({
					value,
					label: getMonthLabel(value),
				}));

			return e.json(200, months);
		} catch (error) {
			console.log("[betweiss] leaderboard months failed:", error);
			if (error && typeof error === "object" && "status" in error && "message" in error) {
				throw error;
			}

			throw new BadRequestError(
				error instanceof Error ? error.message : "Something went wrong while processing your request.",
			);
		}
	},
	$apis.requireAuth(),
);

	routerAdd(
		"POST",
		"/api/betweiss/create-bet",
		(e) => {
			try {
				const normalizeUserIds = (value) => {
					const source = Array.isArray(value) ? value : [];
					const normalized = [];
					const seen = new Set();

					for (const entry of source) {
						const userId = String(entry || "").trim();
						if (!userId || seen.has(userId)) {
							continue;
						}

						if (userId.length > 32) {
							throw new BadRequestError("One of the excluded people has an invalid id.");
						}

						seen.add(userId);
						normalized.push(userId);
					}

					return normalized;
				};

				const auth = e.auth;
				const creationBonus = 20;
				const data = new DynamicModel({
					title: "",
					category: "",
					description: "",
					optionA: "",
					optionB: "",
					closeAt: "",
					seedAmount: 0,
					excludedUserIds: [],
				});

			if (!auth) {
				throw new UnauthorizedError("Sign in first.");
			}

			e.bindBody(data);

			const title = String(data.title || "").trim();
			const category = String(data.category || "").trim();
				const description = String(data.description || "").trim();
				const optionA = String(data.optionA || "").trim();
				const optionB = String(data.optionB || "").trim();
				const closeAt = String(data.closeAt || "").trim();
				const seedAmount = Number(data.seedAmount);
				const requestedExcludedUserIds = normalizeUserIds(data.excludedUserIds);

			if (!title) {
				throw new BadRequestError("Title is required.");
			}

			if (title.length > 140) {
				throw new BadRequestError("Title is too long.");
			}

			if (!category) {
				throw new BadRequestError("Category is required.");
			}

			if (category.length > 60) {
				throw new BadRequestError("Category is too long.");
			}

			if (!description) {
				throw new BadRequestError("Description is required.");
			}

			if (description.length > 1000) {
				throw new BadRequestError("Description is too long.");
			}

			if (!optionA) {
				throw new BadRequestError("Option A is required.");
			}

			if (optionA.length > 120) {
				throw new BadRequestError("Option A is too long.");
			}

			if (!optionB) {
				throw new BadRequestError("Option B is required.");
			}

			if (optionB.length > 120) {
				throw new BadRequestError("Option B is too long.");
			}

			if (!closeAt) {
				throw new BadRequestError("Close date is required.");
			}

			if (closeAt.length > 64) {
				throw new BadRequestError("Close time is too long.");
			}

			const parsedCloseAt = new Date(closeAt);

			if (Number.isNaN(parsedCloseAt.getTime())) {
				throw new BadRequestError("Close time is invalid.");
			}

			if (!Number.isFinite(seedAmount) || seedAmount < 0 || !Number.isInteger(seedAmount)) {
				throw new BadRequestError("Seed amount must be a whole number.");
			}

			if (seedAmount < 50) {
				throw new BadRequestError("Starter pot must be at least 50 tokens.");
			}

			if (optionA.toLowerCase() === optionB.toLowerCase()) {
				throw new BadRequestError("Options must be distinct.");
			}

				e.app.runInTransaction((txApp) => {
					const user = txApp.findRecordById("users", auth.id);
					const balance = user.getInt("wallet_balance");
					const createdAt = new Date().toISOString();
					const excludedUserIds = [];

					if (seedAmount > balance) {
						throw new BadRequestError("Not enough wallet balance for that starter pot.");
					}

					for (const excludedUserId of requestedExcludedUserIds) {
						if (excludedUserId === user.id) {
							continue;
						}

						try {
							txApp.findRecordById("users", excludedUserId);
						} catch {
							throw new BadRequestError("One of the excluded people could not be found.");
						}

						excludedUserIds.push(excludedUserId);
					}

					const bets = txApp.findCollectionByNameOrId("bets");
					const betOptions = txApp.findCollectionByNameOrId("bet_options");
					const wagers = txApp.findCollectionByNameOrId("wagers");
					const firstSeed = Math.ceil(seedAmount / 2);
					const secondSeed = Math.floor(seedAmount / 2);

					user.set("wallet_balance", balance - seedAmount + creationBonus);
					txApp.save(user);

					const bet = new Record(bets);
					bet.set("title", title);
					bet.set("category", category);
					bet.set("description", description);
					bet.set("creator_id", user.id);
					bet.set(
						"creator_name",
						user.getString("display_name") || user.getString("email").split("@")[0] || "Player",
					);
					bet.set("created_at", createdAt);
					bet.set("close_time", parsedCloseAt.toISOString());
					bet.set("creator_seed_amount", seedAmount);
					bet.set("burned_on_settlement", 0);
					bet.set("creation_bonus_awarded", true);
					bet.set("engagement_bonus_awarded", false);
					bet.set("settlement_bonus_awarded", false);
					bet.set("seed_refund_awarded", false);
					bet.set("excluded_user_ids", excludedUserIds.join(","));
					txApp.save(bet);

				const firstOption = new Record(betOptions);
				firstOption.set("bet_id", bet.id);
				firstOption.set("name", optionA);
				firstOption.set("total_staked", firstSeed);
				txApp.save(firstOption);

				const secondOption = new Record(betOptions);
				secondOption.set("bet_id", bet.id);
				secondOption.set("name", optionB);
				secondOption.set("total_staked", secondSeed);
				txApp.save(secondOption);

				if (firstSeed > 0) {
					const wager = new Record(wagers);
					wager.set("bet_id", bet.id);
					wager.set("option_id", firstOption.id);
					wager.set("bettor_name", "Market seed");
					wager.set("amount", firstSeed);
					wager.set("created_at", createdAt);
					wager.set("is_seed", true);
					txApp.save(wager);
				}

				if (secondSeed > 0) {
					const wager = new Record(wagers);
					wager.set("bet_id", bet.id);
					wager.set("option_id", secondOption.id);
					wager.set("bettor_name", "Market seed");
					wager.set("amount", secondSeed);
					wager.set("created_at", createdAt);
					wager.set("is_seed", true);
					txApp.save(wager);
				}
			});

			return e.json(200, {
				message: `Bet "${title}" is live. You earned ${creationBonus} creator tokens.`,
			});
		} catch (error) {
			console.log("[betweiss] create-bet failed:", error);
			if (error && typeof error === "object" && "status" in error && "message" in error) {
				throw error;
			}

			throw new BadRequestError(
				error instanceof Error ? error.message : "Something went wrong while processing your request.",
			);
		}
	},
	$apis.requireAuth(),
);

routerAdd(
	"POST",
	"/api/betweiss/place-wager",
	(e) => {
		try {
			const auth = e.auth;
			const engagementBonus = 40;
			const engagementWagerTarget = 3;
			const data = new DynamicModel({
				betId: "",
				optionId: "",
				amount: 0,
			});

			if (!auth) {
				throw new UnauthorizedError("Sign in first.");
			}

			e.bindBody(data);

			const betId = String(data.betId || "").trim();
			const optionId = String(data.optionId || "").trim();
			const amount = Number(data.amount);

			if (!betId) {
				throw new BadRequestError("Bet id is required.");
			}

			if (!optionId) {
				throw new BadRequestError("Option id is required.");
			}

			if (!Number.isFinite(amount) || amount < 0 || !Number.isInteger(amount)) {
				throw new BadRequestError("Wager amount must be a whole number.");
			}

			if (amount < 10) {
				throw new BadRequestError("Minimum playful conviction is 10 tokens.");
			}

				e.app.runInTransaction((txApp) => {
					const parseUserIds = (value) => {
						if (!value) {
							return [];
						}

						return value
							.split(",")
							.map((entry) => entry.trim())
							.filter(Boolean);
					};

					const user = txApp.findRecordById("users", auth.id);
					const bet = txApp.findRecordById("bets", betId);
					const option = txApp.findRecordById("bet_options", optionId);
				const balance = user.getInt("wallet_balance");
				const createdAt = new Date().toISOString();

				if (option.getString("bet_id") !== bet.id) {
					throw new BadRequestError("That option does not belong to this bet.");
				}

				if (new Date(bet.getString("close_time")).getTime() < Date.now()) {
					throw new BadRequestError("This market is closed.");
				}

				if (bet.getString("resolved_at")) {
					throw new BadRequestError("This market has already been settled.");
				}

				if (bet.getString("cancelled_at")) {
					throw new BadRequestError("This market has already been cancelled.");
				}

					if (bet.getString("creator_id") === user.id) {
						throw new BadRequestError("Creators can't bet on their own market.");
					}

					if (parseUserIds(bet.getString("excluded_user_ids")).includes(user.id)) {
						throw new BadRequestError("The creator excluded you from this market.");
					}

				if (amount > balance) {
					throw new BadRequestError("You don't have enough tokens for that move.");
				}

				const wagers = txApp.findCollectionByNameOrId("wagers");
				const existingWagers = txApp.findRecordsByFilter(
					"wagers",
					`bet_id = "${bet.id}" && option_id = "${option.id}" && bettor_id = "${user.id}" && is_seed = false`,
					"",
					1,
					0,
				);
				const wager = existingWagers[0] ?? new Record(wagers);

				user.set("wallet_balance", balance - amount);
				txApp.save(user);

				option.set("total_staked", option.getInt("total_staked") + amount);
				txApp.save(option);

				wager.set("bet_id", bet.id);
				wager.set("option_id", option.id);
				wager.set("bettor_id", user.id);
				wager.set(
					"bettor_name",
					user.getString("display_name") || user.getString("email").split("@")[0] || "Player",
				);
				wager.set("amount", wager.getInt("amount") + amount);
				wager.set("created_at", createdAt);
				wager.set("is_seed", false);
				txApp.save(wager);

				let creatorBonus = 0;

				if (!bet.getBool("engagement_bonus_awarded")) {
					const communityWagers = txApp.findRecordsByFilter(
						"wagers",
						`bet_id = "${bet.id}" && is_seed = false && bettor_id != "${bet.getString("creator_id")}"`,
						"",
						500,
						0,
					).length;

					if (communityWagers >= engagementWagerTarget) {
						const creator = txApp.findRecordById("users", bet.getString("creator_id"));

						bet.set("engagement_bonus_awarded", true);
						txApp.save(bet);

						creatorBonus = engagementBonus;
						creator.set("wallet_balance", creator.getInt("wallet_balance") + creatorBonus);
						txApp.save(creator);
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
		} catch (error) {
			console.log("[betweiss] place-wager failed:", error);
			if (error && typeof error === "object" && "status" in error && "message" in error) {
				throw error;
			}

			throw new BadRequestError(
				error instanceof Error ? error.message : "Something went wrong while processing your request.",
			);
		}
	},
	$apis.requireAuth(),
);

routerAdd(
	"POST",
	"/api/betweiss/cancel-bet",
	(e) => {
		try {
			const auth = e.auth;
			const data = new DynamicModel({
				betId: "",
			});

			if (!auth) {
				throw new UnauthorizedError("Sign in first.");
			}

			e.bindBody(data);

			const betId = String(data.betId || "").trim();

			if (!betId) {
				throw new BadRequestError("Bet id is required.");
			}

			e.app.runInTransaction((txApp) => {
				const creator = txApp.findRecordById("users", auth.id);
				const bet = txApp.findRecordById("bets", betId);
				const options = txApp.findRecordsByFilter("bet_options", `bet_id = "${bet.id}"`, "", 20, 0);
				const wagers = txApp.findRecordsByFilter("wagers", `bet_id = "${bet.id}"`, "", 1000, 0);
				const creatorClawback = bet.getBool("creation_bonus_awarded") ? 20 : 0;

				if (bet.getString("creator_id") !== creator.id) {
					throw new BadRequestError("Only the creator can cancel this market.");
				}

				if (bet.getString("resolved_at")) {
					throw new BadRequestError("This market has already been settled.");
				}

				if (bet.getString("cancelled_at")) {
					throw new BadRequestError("This market has already been cancelled.");
				}

				const totalPool = options.reduce((sum, entry) => sum + entry.getInt("total_staked"), 0);
				const burned = Math.round(totalPool * 0.1);
				const distributable = totalPool - burned;
				const stakesByUserId = {};
				let refundRecipients = 0;

				for (const wager of wagers) {
					if (wager.getBool("is_seed")) {
						continue;
					}

					const bettorId = wager.getString("bettor_id");
					if (!bettorId) {
						continue;
					}

					stakesByUserId[bettorId] = (stakesByUserId[bettorId] || 0) + wager.getInt("amount");
				}

				stakesByUserId[creator.id] = (stakesByUserId[creator.id] || 0) + bet.getInt("creator_seed_amount");

				for (const [userId, stake] of Object.entries(stakesByUserId)) {
					const participant = txApp.findRecordById("users", userId);
					const baseRefund = totalPool > 0 ? Math.round((stake / totalPool) * distributable) : 0;
					const refund = userId === creator.id ? Math.max(0, baseRefund - creatorClawback) : baseRefund;

					participant.set("wallet_balance", participant.getInt("wallet_balance") + refund);
					txApp.save(participant);
					refundRecipients += 1;
				}

				bet.set("cancelled_at", new Date().toISOString());
				bet.set("burned_on_settlement", burned);
				if (creatorClawback > 0) {
					bet.set("creation_bonus_awarded", false);
				}
				txApp.save(bet);

				creator.set("total_burned", creator.getInt("total_burned") + burned);
				txApp.save(creator);

				return e.json(200, {
					burned,
					refundRecipients,
					creatorClawback,
					message: `Cancelled the market and refunded ${refundRecipients} participant${refundRecipients === 1 ? "" : "s"}.`,
				});
			});
		} catch (error) {
			console.log("[betweiss] cancel-bet failed:", error);
			if (error && typeof error === "object" && "status" in error && "message" in error) {
				throw error;
			}

			throw new BadRequestError(
				error instanceof Error ? error.message : "Something went wrong while processing your request.",
			);
		}
	},
	$apis.requireAuth(),
);

routerAdd(
	"POST",
	"/api/betweiss/settle-bet",
	(e) => {
		try {
			const auth = e.auth;
			const settlementBonusAmount = 15;
			const data = new DynamicModel({
				betId: "",
				optionId: "",
			});

			if (!auth) {
				throw new UnauthorizedError("Sign in first.");
			}

			e.bindBody(data);

			const betId = String(data.betId || "").trim();
			const optionId = String(data.optionId || "").trim();

			if (!betId) {
				throw new BadRequestError("Bet id is required.");
			}

			if (!optionId) {
				throw new BadRequestError("Option id is required.");
			}

			e.app.runInTransaction((txApp) => {
				const creator = txApp.findRecordById("users", auth.id);
				const bet = txApp.findRecordById("bets", betId);
				const option = txApp.findRecordById("bet_options", optionId);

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

				const options = txApp.findRecordsByFilter("bet_options", `bet_id = "${bet.id}"`, "", 20, 0);
				const totalPool = options.reduce((sum, entry) => sum + entry.getInt("total_staked"), 0);
				const burned = Math.round(totalPool * 0.1);
				const distributable = totalPool - burned;
				const winningWagers = txApp.findRecordsByFilter(
					"wagers",
					`bet_id = "${bet.id}" && option_id = "${option.id}" && is_seed = false`,
					"",
					500,
					0,
				);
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
					const winner = txApp.findRecordById("users", bettorId);

					winner.set("wallet_balance", winner.getInt("wallet_balance") + payout);
					txApp.save(winner);
					payoutRecipients += 1;
				}

				bet.set("resolved_option", option.id);
				bet.set("resolved_at", new Date().toISOString());
				bet.set("burned_on_settlement", burned);

				let settlementBonus = 0;
				let seedRefund = 0;

				if (!bet.getBool("settlement_bonus_awarded")) {
					settlementBonus = settlementBonusAmount;
					bet.set("settlement_bonus_awarded", true);
					creator.set("wallet_balance", creator.getInt("wallet_balance") + settlementBonus);
				}

				if (bet.getBool("engagement_bonus_awarded") && !bet.getBool("seed_refund_awarded")) {
					seedRefund = bet.getInt("creator_seed_amount");
					bet.set("seed_refund_awarded", true);
					creator.set("wallet_balance", creator.getInt("wallet_balance") + seedRefund);
				}

				creator.set("total_burned", creator.getInt("total_burned") + burned);
				txApp.save(creator);
				txApp.save(bet);

				return e.json(200, {
					optionName: option.getString("name"),
					burned,
					settlementBonus,
					seedRefund,
					payoutRecipients,
					message: `Settled "${option.getString("name")}" and paid out ${payoutRecipients} winner${payoutRecipients === 1 ? "" : "s"}.`,
				});
			});
		} catch (error) {
			console.log("[betweiss] settle-bet failed:", error);
			if (error && typeof error === "object" && "status" in error && "message" in error) {
				throw error;
			}

			throw new BadRequestError(
				error instanceof Error ? error.message : "Something went wrong while processing your request.",
			);
		}
	},
	$apis.requireAuth(),
);
