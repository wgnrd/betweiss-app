import type { RecordModel } from "pocketbase";
import {
	CREATION_BONUS,
	MARKET_SEED_NAME,
	STARTING_BALANCE,
	type AuthUser,
	type Bet,
	type DailyClaim,
	type CreateBetInput,
	type LeaderboardMonthOption,
	type MarketState,
	type MonthlyLeaderboard,
	type Outcome,
	type UserDirectoryEntry,
	type Wager,
	buildBetCloseAt,
	createDefaultState,
	getDayStamp,
} from "$lib/market.js";
import { getDisplayName, mapPocketBaseError, pb, refreshAuthRecord, type PocketBaseUserRecord } from "$lib/pocketbase.js";

type BetRecord = RecordModel & {
	title: string;
	category: string;
	description: string;
	creator_id: string;
	creator_name?: string;
	created_at?: string;
	close_time: string;
	creator_seed_amount?: number;
	resolved_option?: string;
	resolved_at?: string;
	cancelled_at?: string;
	burned_on_settlement?: number;
	creation_bonus_awarded?: boolean;
	engagement_bonus_awarded?: boolean;
	settlement_bonus_awarded?: boolean;
	seed_refund_awarded?: boolean;
	excluded_user_ids?: string;
};

type BetOptionRecord = RecordModel & {
	bet_id: string;
	name: string;
	total_staked?: number;
};

type WagerRecord = RecordModel & {
	bet_id: string;
	option_id: string;
	bettor_id?: string;
	bettor_name?: string;
	created_at?: string;
	amount: number;
	is_seed?: boolean;
};

type DailyClaimRecord = RecordModel & {
	user_id: string;
	claim_day: string;
	created_at?: string;
	amount: number;
};

type ActionResponse = {
	message?: string;
	optionName?: string;
	creatorBonus?: number;
	burned?: number;
	settlementBonus?: number;
	seedRefund?: number;
	payoutRecipients?: number;
	refundRecipients?: number;
	creatorClawback?: number;
};

type AuthPayload = {
	email: string;
	password: string;
	displayName?: string;
};

function getAuthUser(record: PocketBaseUserRecord | null): AuthUser | null {
	if (!record) {
		return null;
	}

	return {
		id: record.id,
		email: record.email,
		displayName: getDisplayName(record),
		walletBalance: record.wallet_balance ?? 0,
		totalClaimed: record.total_claimed ?? 0,
		totalBurned: record.total_burned ?? 0,
		lastClaimDay: record.last_claim_day ?? getDayStamp(new Date(0)),
		claimStreak: record.claim_streak ?? 0,
		bestClaimStreak: record.best_claim_streak ?? 0,
	};
}

function requireAuthUser() {
	const authUser = getAuthUser(pb.authStore.record as unknown as PocketBaseUserRecord | null);
	if (!authUser) {
		throw new Error("Sign in on the auth page to load your PocketBase-backed wallet.");
	}

	return authUser;
}

function mapWager(record: WagerRecord): Wager {
	return {
		id: record.id,
		amount: record.amount,
		bettorId: record.bettor_id || null,
		by: record.is_seed ? MARKET_SEED_NAME : record.bettor_name?.trim() || "Player",
		createdAt: record.created_at || "",
		isSeed: Boolean(record.is_seed),
	};
}

function mapDailyClaim(record: DailyClaimRecord): DailyClaim {
	return {
		id: record.id,
		amount: record.amount,
		claimDay: record.claim_day,
		createdAt: record.created_at || "",
	};
}

function parseTimestamp(value: string | null | undefined) {
	if (!value) {
		return 0;
	}

	const timestamp = Date.parse(value);
	return Number.isNaN(timestamp) ? 0 : timestamp;
}

function parseUserIds(value: string | null | undefined) {
	if (!value) {
		return [];
	}

	return value
		.split(",")
		.map((entry) => entry.trim())
		.filter(Boolean);
}

function mergeWagers(wagers: Wager[]) {
	const grouped = new Map<string, Wager>();

	for (const wager of wagers) {
		const key = wager.isSeed
			? `seed:${wager.id}`
			: wager.bettorId
				? `bettor:${wager.bettorId}`
				: `wager:${wager.id}`;
		const current = grouped.get(key);

		if (!current) {
			grouped.set(key, { ...wager });
			continue;
		}

		current.amount += wager.amount;
		if (parseTimestamp(wager.createdAt) >= parseTimestamp(current.createdAt)) {
			current.createdAt = wager.createdAt;
			current.id = wager.id;
		}
	}

	return [...grouped.values()];
}

function mapBet(
	record: BetRecord,
	options: BetOptionRecord[],
	wagersByOptionId: Map<string, Wager[]>,
): Bet {
	const betOptions: Outcome[] = options
		.filter((option) => option.bet_id === record.id)
		.map((option) => ({
			id: option.id,
			name: option.name,
			total: option.total_staked ?? 0,
			wagers: wagersByOptionId.get(option.id) ?? [],
		}));

	return {
		id: record.id,
		title: record.title,
		category: record.category,
		description: record.description,
		createdAt: record.created_at || "",
		creatorId: record.creator_id,
		createdBy: record.creator_name?.trim() || "Player",
		creatorSeedAmount: record.creator_seed_amount ?? 0,
		closesAt: record.close_time,
		resolvedAt: record.resolved_at || undefined,
		cancelledAt: record.cancelled_at || undefined,
		resolvedOptionId: record.resolved_option || undefined,
		burnedOnSettlement: record.burned_on_settlement ?? 0,
		creationBonusAwarded: Boolean(record.creation_bonus_awarded),
		engagementBonusAwarded: Boolean(record.engagement_bonus_awarded),
		settlementBonusAwarded: Boolean(record.settlement_bonus_awarded),
		seedRefundAwarded: Boolean(record.seed_refund_awarded),
		excludedUserIds: parseUserIds(record.excluded_user_ids),
		options: betOptions,
	};
}

async function callGameAction<T extends ActionResponse>(
	path: string,
	body: Record<string, unknown> = {},
) {
	try {
		return await pb.send<T>(path, {
			method: "POST",
			body,
		});
	} catch (error) {
		throw new Error(mapPocketBaseError(error));
	}
}

export async function getCurrentUser() {
	const record = await refreshAuthRecord();
	return getAuthUser(record);
}

export function getCachedCurrentUser() {
	if (!pb.authStore.isValid) {
		return null;
	}

	return getAuthUser(pb.authStore.record as unknown as PocketBaseUserRecord | null);
}

export function getCachedMarketState(): MarketState {
	const authUser = getCachedCurrentUser();
	if (!authUser) {
		return createDefaultState();
	}

	return {
		...createDefaultState(),
		isAuthenticated: true,
		currentUserId: authUser.id,
		currentUserName: authUser.displayName,
		wallet: authUser.walletBalance,
		totalClaimed: authUser.totalClaimed,
		totalBurned: authUser.totalBurned,
		lastClaimDay: authUser.lastClaimDay,
		claimStreak: authUser.claimStreak,
		bestClaimStreak: authUser.bestClaimStreak,
	};
}

export async function signIn({ email, password }: AuthPayload) {
	try {
		const auth = await pb.collection("users").authWithPassword(email, password);
		return getAuthUser(auth.record as unknown as PocketBaseUserRecord);
	} catch (error) {
		throw new Error(mapPocketBaseError(error));
	}
}

export async function signUp({ email, password, displayName }: AuthPayload) {
	try {
		await pb.collection("users").create({
			email,
			password,
			passwordConfirm: password,
			display_name: displayName?.trim() || email.split("@")[0],
			wallet_balance: STARTING_BALANCE,
			total_claimed: STARTING_BALANCE,
			total_burned: 0,
			last_claim_day: "",
			claim_streak: 0,
			best_claim_streak: 0,
		});

		const auth = await pb.collection("users").authWithPassword(email, password);
		return getAuthUser(auth.record as unknown as PocketBaseUserRecord);
	} catch (error) {
		throw new Error(mapPocketBaseError(error));
	}
}

export function signOut() {
	pb.authStore.clear();
}

export async function loadMarketState(): Promise<MarketState> {
	const cachedState = getCachedMarketState();
	const baseState = createDefaultState();
	const refreshedRecord = await refreshAuthRecord();
	const authUser = getAuthUser(refreshedRecord) ?? getCachedCurrentUser();

	try {
		const [bets, options, wagers, dailyClaims, userRecord] = await Promise.all([
			pb.collection("bets").getFullList<BetRecord>(),
			pb.collection("bet_options").getFullList<BetOptionRecord>(),
			pb.collection("wagers").getFullList<WagerRecord>(),
			authUser ? pb.collection("daily_claims").getFullList<DailyClaimRecord>() : Promise.resolve([]),
			authUser ? pb.collection("users").getOne<PocketBaseUserRecord>(authUser.id) : Promise.resolve(null),
		]);

		const wagersByOptionId = new Map<string, Wager[]>();

		for (const record of wagers) {
			const current = wagersByOptionId.get(record.option_id) ?? [];
			current.push(mapWager(record));
			wagersByOptionId.set(record.option_id, current);
		}

		for (const [optionId, optionWagers] of wagersByOptionId) {
			wagersByOptionId.set(optionId, mergeWagers(optionWagers));
		}

		return {
			...baseState,
			isAuthenticated: Boolean(authUser),
			currentUserId: authUser?.id ?? null,
			currentUserName: authUser?.displayName ?? "",
			wallet: userRecord?.wallet_balance ?? 0,
			totalClaimed: userRecord?.total_claimed ?? 0,
			totalBurned: userRecord?.total_burned ?? 0,
			lastClaimDay: userRecord?.last_claim_day ?? baseState.lastClaimDay,
			claimStreak: userRecord?.claim_streak ?? 0,
			bestClaimStreak: userRecord?.best_claim_streak ?? 0,
			dailyClaims: dailyClaims
				.slice()
				.sort((left, right) => new Date(right.created).getTime() - new Date(left.created).getTime())
				.map(mapDailyClaim),
			bets: bets
				.slice()
				.sort((left, right) => new Date(right.created).getTime() - new Date(left.created).getTime())
				.map((bet) => mapBet(bet, options, wagersByOptionId)),
		};
	} catch (error) {
		return cachedState;
	}
}

export async function loadUserDirectory(): Promise<UserDirectoryEntry[]> {
	requireAuthUser();

	try {
		const users = await pb.collection("users").getFullList<PocketBaseUserRecord>({
			sort: "display_name,email",
		});

		return users.map((user) => ({
			id: user.id,
			displayName: getDisplayName(user),
		}));
	} catch (error) {
		throw new Error(mapPocketBaseError(error));
	}
}

export async function claimDailyDrip() {
	requireAuthUser();
	return callGameAction<ActionResponse>("/api/betweiss/claim-daily-drip");
}

export async function createBet(input: CreateBetInput) {
	requireAuthUser();
	const closeAt = buildBetCloseAt(input.closeDate, input.closeTime);

	const response = await callGameAction<ActionResponse>("/api/betweiss/create-bet", {
		title: input.title,
		category: input.category,
		description: input.description,
		optionA: input.optionA,
		optionB: input.optionB,
		closeAt,
		seedAmount: input.seedAmount,
		excludedUserIds: input.excludedUserIds,
	});

	return {
		...response,
		message:
			response.message ??
			`Bet launched. Your wallet was debited by ${input.seedAmount.toLocaleString()} and credited ${CREATION_BONUS.toLocaleString()} creator tokens.`,
	};
}

export async function placeWager(betId: string, optionId: string, amount: number) {
	return callGameAction<ActionResponse>("/api/betweiss/place-wager", {
		betId,
		optionId,
		amount,
	});
}

export async function settleBet(betId: string, optionId: string) {
	return callGameAction<ActionResponse>("/api/betweiss/settle-bet", {
		betId,
		optionId,
	});
}

export async function cancelBet(betId: string) {
	return callGameAction<ActionResponse>("/api/betweiss/cancel-bet", {
		betId,
	});
}

export async function loadMonthlyLeaderboard(month?: string) {
	requireAuthUser();

	try {
		return await pb.send<MonthlyLeaderboard>("/api/betweiss/leaderboard/monthly", {
			method: "GET",
			query: month ? { month } : undefined,
		});
	} catch (error) {
		throw new Error(mapPocketBaseError(error));
	}
}

export async function loadLeaderboardMonths() {
	requireAuthUser();

	try {
		return await pb.send<LeaderboardMonthOption[]>("/api/betweiss/leaderboard/months", {
			method: "GET",
		});
	} catch (error) {
		throw new Error(mapPocketBaseError(error));
	}
}
