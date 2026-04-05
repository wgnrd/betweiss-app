export type Wager = {
	id: string;
	amount: number;
	bettorId: string | null;
	by: string;
	createdAt: string;
	isSeed: boolean;
};

export type DailyClaim = {
	id: string;
	amount: number;
	claimDay: string;
	createdAt: string;
};

export type Outcome = {
	id: string;
	name: string;
	total: number;
	wagers: Wager[];
};

export type Bet = {
	id: string;
	title: string;
	category: string;
	description: string;
	createdAt: string;
	creatorId: string;
	createdBy: string;
	creatorSeedAmount: number;
	closesAt: string;
	resolvedAt?: string;
	cancelledAt?: string;
	resolvedOptionId?: string;
	burnedOnSettlement?: number;
	creationBonusAwarded: boolean;
	engagementBonusAwarded: boolean;
	settlementBonusAwarded: boolean;
	seedRefundAwarded: boolean;
	excludedUserIds: string[];
	options: Outcome[];
};

export type MarketState = {
	isAuthenticated: boolean;
	currentUserId: string | null;
	currentUserName: string;
	wallet: number;
	totalClaimed: number;
	totalBurned: number;
	lastClaimDay: string;
	claimStreak: number;
	bestClaimStreak: number;
	dailyClaims: DailyClaim[];
	bets: Bet[];
};

export type CreateBetInput = {
	title: string;
	category: string;
	description: string;
	optionA: string;
	optionB: string;
	closeDate: string;
	closeTime: string;
	seedAmount: number;
	excludedUserIds: string[];
};

export type UserDirectoryEntry = {
	id: string;
	displayName: string;
};

export type AuthUser = {
	id: string;
	email: string;
	displayName: string;
	walletBalance: number;
	totalClaimed: number;
	totalBurned: number;
	lastClaimDay: string;
	claimStreak: number;
	bestClaimStreak: number;
};

export type MonthlyLeaderboardEntry = {
	userId: string;
	displayName: string;
	totalEarned: number;
	dailyClaims: number;
	rewardsAndRefunds: number;
	winnings: number;
};

export type MonthlyLeaderboard = {
	monthStart: string;
	monthEnd: string;
	entries: MonthlyLeaderboardEntry[];
};

export type LeaderboardMonthOption = {
	value: string;
	label: string;
};

export const DAILY_DRIP = 100;
export const STARTING_BALANCE = 600;
export const BURN_RATE = 0.1;
export const MARKET_SEED_NAME = "Market seed";
export const MINIMUM_SEED_AMOUNT = 50;
export const CREATION_BONUS = 20;
export const ENGAGEMENT_BONUS = 40;
export const SETTLEMENT_BONUS = 15;
export const ENGAGEMENT_WAGER_TARGET = 3;
export const DEFAULT_CLOSE_TIME = "18:00";

export function getDayStamp(date: Date) {
	return date.toISOString().slice(0, 10);
}

export function addDays(date: Date, amount: number) {
	return new Date(date.getTime() + amount * 86_400_000);
}

export function formatDateInput(date: Date) {
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
		date.getDate()
	).padStart(2, "0")}`;
}

export function buildBetCloseAt(closeDate: string, closeTime?: string) {
	const trimmedDate = closeDate.trim();
	const trimmedTime = closeTime?.trim() || DEFAULT_CLOSE_TIME;

	if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate)) {
		throw new Error("Close date is invalid.");
	}

	if (!/^\d{2}:\d{2}$/.test(trimmedTime)) {
		throw new Error("Close time is invalid.");
	}

	const [year, month, day] = trimmedDate.split("-").map(Number);
	const [hours, minutes] = trimmedTime.split(":").map(Number);
	const closeAt = new Date(year, month - 1, day, hours, minutes, 0, 0);

	if (
		Number.isNaN(closeAt.getTime()) ||
		closeAt.getFullYear() !== year ||
		closeAt.getMonth() !== month - 1 ||
		closeAt.getDate() !== day ||
		closeAt.getHours() !== hours ||
		closeAt.getMinutes() !== minutes
	) {
		throw new Error("Close date is invalid.");
	}

	return closeAt.toISOString();
}

export function createDefaultState(): MarketState {
	return {
		isAuthenticated: false,
		currentUserId: null,
		currentUserName: "",
		wallet: 0,
		totalClaimed: 0,
		totalBurned: 0,
		lastClaimDay: getDayStamp(addDays(new Date(), -1)),
		claimStreak: 0,
		bestClaimStreak: 0,
		dailyClaims: [],
		bets: [],
	};
}

export function calculateBurn(amount: number) {
	const burned = Math.round(amount * BURN_RATE);
	return { burned, distributable: amount - burned };
}

export function getPendingDrip(lastClaimDay: string): number {
	const claimedToday = lastClaimDay === getDayStamp(new Date());
	return claimedToday ? 0 : DAILY_DRIP;
}

export function formatOdds(option: Outcome, totalPool: number) {
	if (option.total <= 0 || totalPool <= 0) {
		return "Open odds";
	}

	return `${(totalPool / option.total).toFixed(2)}x payout`;
}

export function getShare(option: Outcome, totalPool: number) {
	if (totalPool <= 0) {
		return 0;
	}

	return Math.round((option.total / totalPool) * 100);
}

export function getTotalPool(bet: Bet) {
	return bet.options.reduce((sum, option) => sum + option.total, 0);
}

function getCommunityWagerKey(wager: Wager) {
	if (wager.isSeed) {
		return `seed:${wager.id}`;
	}

	return wager.bettorId ? `bettor:${wager.bettorId}` : `wager:${wager.id}`;
}

export function countWagersForOption(option: Outcome) {
	return new Set(option.wagers.map(getCommunityWagerKey)).size;
}

export function countWagersForBet(bet: Bet) {
	return bet.options.reduce((sum, option) => sum + countWagersForOption(option), 0);
}

export function getCreatorRewardTotal(bet: Bet) {
	return (
		(bet.creationBonusAwarded ? CREATION_BONUS : 0) +
		(bet.engagementBonusAwarded ? ENGAGEMENT_BONUS : 0) +
		(bet.settlementBonusAwarded ? SETTLEMENT_BONUS : 0) +
		(bet.seedRefundAwarded ? bet.creatorSeedAmount : 0)
	);
}

export function getCreatorNetPosition(bet: Bet) {
	return getCreatorRewardTotal(bet) - bet.creatorSeedAmount;
}

export function isUserExcludedFromBet(bet: Bet, userId: string | null | undefined) {
	if (!userId) {
		return false;
	}

	return bet.excludedUserIds.includes(userId);
}

export function countCommunityWagers(bet: Bet) {
	return bet.options.reduce((sum, option) => {
		const uniqueWagers = new Set(
			option.wagers
				.filter((wager) => !wager.isSeed && wager.bettorId !== bet.creatorId)
				.map(getCommunityWagerKey),
		);
		return sum + uniqueWagers.size;
	}, 0);
}

export function getEngagementProgress(bet: Bet) {
	return Math.min(countCommunityWagers(bet), ENGAGEMENT_WAGER_TARGET);
}

export function getWinningOption(bet: Bet) {
	if (!bet.resolvedOptionId) {
		return null;
	}

	return bet.options.find((option) => option.id === bet.resolvedOptionId) ?? null;
}

export function isBetCancelled(bet: Bet) {
	return Boolean(bet.cancelledAt);
}
