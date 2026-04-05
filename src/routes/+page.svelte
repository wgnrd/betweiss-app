<svelte:options runes={true} />

<script lang="ts">
	import { onDestroy, onMount } from "svelte";
	import { cancelBet, claimDailyDrip, getCachedMarketState, loadMarketState, placeWager, settleBet } from "$lib/backend.js";
	import { Button } from "$lib/components/ui/button/index.js";
	import { Badge } from "$lib/components/ui/badge/index.js";
	import { Progress } from "$lib/components/ui/progress/index.js";
	import { Separator } from "$lib/components/ui/separator/index.js";
	import * as Card from "$lib/components/ui/card/index.js";
	import BetMarketCard from "$lib/components/bet-market-card.svelte";
	import Coins from "phosphor-svelte/lib/Coins";
	import FireSimple from "phosphor-svelte/lib/FireSimple";
	import LockSimple from "phosphor-svelte/lib/LockSimple";
	import Sparkle from "phosphor-svelte/lib/Sparkle";
	import TrendUp from "phosphor-svelte/lib/TrendUp";
	import Trophy from "phosphor-svelte/lib/Trophy";
	import {
		DAILY_DRIP,
		type MarketState,
		addDays,
		calculateBurn,
		formatOdds,
		getPendingDrip,
		getShare,
		getTotalPool,
	} from "$lib/market.js";

	let loaded = $state(false);
	let toast = $state("");
	let toastTimer: number | undefined;
	let market: MarketState = $state(getCachedMarketState());
	let claimPhase = $state<"idle" | "holding" | "shaking" | "burst">("idle");
	let claimHoldProgress = $state(0);
	let revealedDrip = $state(0);
	let holdInterval: number | undefined;
	let holdTimeout: number | undefined;
	let rewardTimeout: number | undefined;

	const HOLD_TO_CLAIM_MS = 1250;

	let pendingDrip = $derived(getPendingDrip(market.lastClaimDay));
	let potentialWinnings = $derived(
		market.bets.reduce((betTotal, bet) => {
			if (new Date(bet.closesAt).getTime() < Date.now() || bet.resolvedAt) {
				return betTotal;
			}

			const totalPool = getTotalPool(bet);
			const { distributable } = calculateBurn(totalPool);

			return (
				betTotal +
				bet.options.reduce((optionTotal, option) => {
					const yourStake = option.wagers
						.filter((wager) => wager.bettorId === market.currentUserId)
						.reduce((wagerTotal, wager) => wagerTotal + wager.amount, 0);

					if (yourStake <= 0 || option.total <= 0) {
						return optionTotal;
					}

					return optionTotal + Math.round((yourStake / option.total) * distributable);
				}, 0)
			);
		}, 0)
	);
	let totalStaked = $derived(
		market.bets.reduce((betTotal, bet) => {
			return (
				betTotal +
				bet.options.reduce((optionTotal, option) => {
					return (
						optionTotal +
						option.wagers
							.filter((wager) => wager.bettorId === market.currentUserId)
							.reduce((wagerTotal, wager) => wagerTotal + wager.amount, 0)
					);
				}, 0)
			);
		}, 0)
	);
	let betsJoined = $derived(
		market.bets.filter((bet) =>
			bet.options.some((option) => option.wagers.some((wager) => wager.bettorId === market.currentUserId))
		)
			.length
	);
	let openBets = $derived(
		[...market.bets]
			.filter((bet) => new Date(bet.closesAt).getTime() >= Date.now())
			.sort((left, right) => new Date(left.closesAt).getTime() - new Date(right.closesAt).getTime())
	);
	let hottestBet = $derived.by(() => {
		let best: { id: string; title: string; pool: number } | null = null;

		for (const bet of market.bets) {
			if (bet.resolvedAt) {
				continue;
			}

			const pool = getTotalPool(bet);
			if (!best || pool > best.pool) {
				best = { id: bet.id, title: bet.title, pool };
			}
		}

		return best;
	});
	let hottestBets = $derived(
		[...openBets]
			.sort((left, right) => getTotalPool(right) - getTotalPool(left))
			.slice(0, 3)
	);
	let claimAccent = $derived.by(() => {
		if (pendingDrip <= 0) {
			return "oklch(0.72 0 0)";
		}

		if (claimPhase === "burst") {
			return "oklch(0.8 0.17 82)";
		}

		const progress = Math.max(0, Math.min(claimHoldProgress, 100)) / 100;
		const easedProgress = Math.pow(progress, 0.62);
		const hue = 145 - easedProgress * 145;
		return `hsl(${hue} 78% 52%)`;
	});

	onMount(() => {
		void refreshMarket();
	});

	onDestroy(() => {
		clearClaimTimers();
	});

	function showToast(message: string) {
		toast = message;
		window.clearTimeout(toastTimer);
		toastTimer = window.setTimeout(() => {
			toast = "";
		}, 2400);
	}

	function clearClaimTimers() {
		if (typeof window === "undefined") {
			return;
		}

		window.clearInterval(holdInterval);
		window.clearTimeout(holdTimeout);
		window.clearTimeout(rewardTimeout);
	}

	function beginClaimHold() {
		if (!market.isAuthenticated) {
			showToast("Sign in on the auth page to claim your daily drip.");
			return;
		}

		if (claimPhase === "burst" || pendingDrip <= 0) {
			if (pendingDrip <= 0) {
				showToast("No fresh drip yet. Swing back tomorrow for more spark tokens.");
			}
			return;
		}

		clearClaimTimers();
		revealedDrip = 0;
		claimPhase = "holding";
		claimHoldProgress = 0;

		const startedAt = performance.now();
		holdInterval = window.setInterval(() => {
			const elapsed = performance.now() - startedAt;
			claimHoldProgress = Math.min((elapsed / HOLD_TO_CLAIM_MS) * 100, 100);
			claimPhase = claimHoldProgress > 52 ? "shaking" : "holding";
		}, 16);

		holdTimeout = window.setTimeout(() => {
			void completeClaim();
		}, HOLD_TO_CLAIM_MS);
	}

	function cancelClaimHold() {
		if (claimPhase === "burst") {
			return;
		}

		clearClaimTimers();
		claimPhase = "idle";
		claimHoldProgress = 0;
	}

	function handleClaimClick(event: MouseEvent) {
		if (!market.isAuthenticated) {
			return;
		}

		event.preventDefault();

		if (claimPhase === "holding" || claimPhase === "shaking" || claimPhase === "burst") {
			return;
		}

		void completeClaim();
	}

	async function completeClaim() {
		clearClaimTimers();

		if (!market.isAuthenticated) {
			showToast("Sign in on the auth page to claim your daily drip.");
			claimPhase = "idle";
			claimHoldProgress = 0;
			return;
		}

		if (pendingDrip <= 0) {
			showToast("No fresh drip yet. Swing back tomorrow for more spark tokens.");
			claimPhase = "idle";
			claimHoldProgress = 0;
			return;
		}

		claimPhase = "burst";
		claimHoldProgress = 100;
		revealedDrip = pendingDrip;

		try {
			const result = await claimDailyDrip();
			await refreshMarket();
			showToast(result.message ?? `Claimed ${pendingDrip.toLocaleString()} spark tokens.`);
		} catch (error) {
			claimPhase = "idle";
			claimHoldProgress = 0;
			revealedDrip = 0;
			showToast(error instanceof Error ? error.message : "Daily claim failed.");
			return;
		}

		rewardTimeout = window.setTimeout(() => {
			claimPhase = "idle";
			claimHoldProgress = 0;
			revealedDrip = 0;
		}, 1200);
	}

	async function refreshMarket() {
		try {
			market = await loadMarketState();
		} catch (error) {
			showToast(error instanceof Error ? error.message : "Could not load the market.");
		} finally {
			loaded = true;
		}
	}

	async function handlePlaceWager(betId: string, optionId: string, amount: number) {
		if (!market.isAuthenticated) {
			showToast("Sign in on the auth page before placing a wager.");
			return;
		}

		if (!Number.isFinite(amount) || amount < 10) {
			showToast("Minimum playful conviction is 10 tokens.");
			return;
		}

		if (amount > market.wallet) {
			showToast("You don't have enough tokens for that move.");
			return;
		}

		try {
			const result = await placeWager(betId, optionId, amount);
			await refreshMarket();
			showToast(`You backed "${result.optionName}" with ${amount.toLocaleString()} tokens.`);

			if ((result.creatorBonus ?? 0) > 0) {
				showToast(
					`You backed "${result.optionName}" with ${amount.toLocaleString()} tokens. The creator also unlocked a ${result.creatorBonus?.toLocaleString()} engagement bonus.`,
				);
			}
		} catch (error) {
			showToast(error instanceof Error ? error.message : "That wager could not be placed.");
		}
	}

	async function handleSettleBet(betId: string, optionId: string) {
		if (!market.isAuthenticated) {
			showToast("Sign in on the auth page before settling a market.");
			return;
		}

		try {
			const result = await settleBet(betId, optionId);
			await refreshMarket();
			const refundLine =
				(result.seedRefund ?? 0) > 0
					? ` Your ${result.seedRefund?.toLocaleString()} seed was also refunded.`
					: "";
			showToast(
				`Settled "${result.optionName}". Burned ${result.burned?.toLocaleString() ?? "0"} tokens, paid out ${result.payoutRecipients ?? 0} winner${result.payoutRecipients === 1 ? "" : "s"}, and added ${(result.settlementBonus ?? 0).toLocaleString()} creator-settlement tokens.${refundLine}`,
			);
		} catch (error) {
			showToast(error instanceof Error ? error.message : "That market could not be settled.");
		}
	}

	async function handleCancelBet(betId: string) {
		if (!market.isAuthenticated) {
			showToast("Sign in on the auth page before cancelling a market.");
			return;
		}

		try {
			const result = await cancelBet(betId);
			await refreshMarket();
			const clawbackLine =
				(result.creatorClawback ?? 0) > 0
					? ` The ${result.creatorClawback?.toLocaleString()} launch bonus was also clawed back.`
					: "";
			showToast(
				`Cancelled the market. Burned ${result.burned?.toLocaleString() ?? "0"} tokens and refunded ${result.refundRecipients ?? 0} participant${result.refundRecipients === 1 ? "" : "s"}.${clawbackLine}`,
			);
		} catch (error) {
			showToast(error instanceof Error ? error.message : "That market could not be cancelled.");
		}
	}
</script>

<svelte:head>
	<title>Betweiss | Office Odds Club</title>
	<meta
		name="description"
		content="A playful internal betting board with daily tokens, crowd-driven odds, and zero real-money stakes."
	/>
</svelte:head>

<div class="min-h-screen bg-[radial-gradient(circle_at_top_left,_rgba(252,201,91,0.28),_transparent_28%),radial-gradient(circle_at_top_right,_rgba(120,196,255,0.18),_transparent_24%),linear-gradient(135deg,_var(--background)_0%,_color-mix(in_oklab,var(--background)_70%,white)_48%,_color-mix(in_oklab,var(--background)_82%,var(--accent))_100%)]">
	<div class="mx-auto flex min-h-screen w-full max-w-7xl flex-col gap-6 px-4 py-6 md:px-6 lg:px-8">
		<section class="grid gap-6 xl:grid-cols-[1.35fr_0.95fr]">
			<Card.Root class="overflow-hidden border-border/60 bg-card/90 shadow-[0_24px_80px_rgba(28,32,51,0.14)] backdrop-blur">
				<Card.Content class="space-y-8 p-6 md:p-8">
					<div class="flex items-center gap-3">
						<Badge class="bg-[color:var(--chart-4)]/15 text-[color:var(--chart-4)] hover:bg-[color:var(--chart-4)]/15">
							Internal market
						</Badge>
						<Badge variant="outline">{market.isAuthenticated ? "Live market" : "Sign-in required"}</Badge>
					</div>

						<div class="space-y-4">
							<h1 class="max-w-4xl text-4xl leading-none font-black tracking-[-0.06em] md:text-6xl">
								Betweiss turns office banter into a token market.
							</h1>
						<p class="max-w-2xl text-sm leading-6 text-muted-foreground md:text-base">
							Everyone gets fresh tokens every day, anyone can open a bet, and the odds shift
							with every wager. It feels like prediction-market energy without any real-money
							weirdness.
						</p>
					</div>

					<div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
						<Card.Root class="border-border/60 bg-background/70">
							<Card.Content class="flex items-start justify-between p-4">
								<div class="space-y-2">
									<p class="text-[11px] uppercase tracking-[0.24em] text-muted-foreground">Wallet</p>
									<p class="text-2xl font-black tracking-[-0.05em]">{market.wallet.toLocaleString()}</p>
								</div>
								<div class="rounded-none border border-border bg-secondary p-2">
									<Coins size={18} />
								</div>
							</Card.Content>
						</Card.Root>

						<Card.Root class="border-border/60 bg-background/70">
							<Card.Content class="flex items-start justify-between p-4">
								<div class="space-y-2">
									<p class="text-[11px] uppercase tracking-[0.24em] text-muted-foreground">Potential winnings</p>
									<p class="text-2xl font-black tracking-[-0.05em]">{potentialWinnings.toLocaleString()}</p>
								</div>
								<div class="rounded-none border border-border bg-secondary p-2">
									<Sparkle size={18} />
								</div>
							</Card.Content>
						</Card.Root>

						<Card.Root class="border-border/60 bg-background/70">
							<Card.Content class="flex items-start justify-between p-4">
								<div class="space-y-2">
									<p class="text-[11px] uppercase tracking-[0.24em] text-muted-foreground">Total staked</p>
									<p class="text-2xl font-black tracking-[-0.05em]">{totalStaked.toLocaleString()}</p>
								</div>
								<div class="rounded-none border border-border bg-secondary p-2">
									<TrendUp size={18} />
								</div>
							</Card.Content>
						</Card.Root>

						<Card.Root class="border-border/60 bg-background/70">
							<Card.Content class="flex items-start justify-between p-4">
								<div class="space-y-2">
									<p class="text-[11px] uppercase tracking-[0.24em] text-muted-foreground">Bets joined</p>
									<p class="text-2xl font-black tracking-[-0.05em]">{betsJoined.toLocaleString()}</p>
								</div>
								<div class="rounded-none border border-border bg-secondary p-2">
									<FireSimple size={18} />
								</div>
							</Card.Content>
						</Card.Root>
					</div>

					<div class="flex flex-wrap gap-3">
						<div class="relative">
							<div
								class={`pointer-events-none absolute -inset-[3px] border border-[color:var(--chart-3)]/35 transition-all duration-150 ${
									claimPhase === "burst" ? "scale-110 opacity-100" : "opacity-0"
								}`}
							></div>
							<div class="pointer-events-none absolute -inset-[3px]">
								<div
									class="absolute top-0 left-0 h-[3px] transition-[width,background-color] duration-75"
									style={`background-color:${claimAccent};width:${Math.min(claimHoldProgress, 25) * 4}%`}
								></div>
								<div
									class="absolute top-0 right-0 w-[3px] transition-[height,background-color] duration-75"
									style={`background-color:${claimAccent};height:${Math.max(Math.min(claimHoldProgress - 25, 25), 0) * 4}%`}
								></div>
								<div
									class="absolute right-0 bottom-0 h-[3px] transition-[width,background-color] duration-75"
									style={`background-color:${claimAccent};width:${Math.max(Math.min(claimHoldProgress - 50, 25), 0) * 4}%`}
								></div>
								<div
									class="absolute bottom-0 left-0 w-[3px] transition-[height,background-color] duration-75"
									style={`background-color:${claimAccent};height:${Math.max(Math.min(claimHoldProgress - 75, 25), 0) * 4}%`}
								></div>
							</div>
						<Button
							href={market.isAuthenticated ? undefined : "/auth?redirectTo=/"}
							class={`relative min-w-52 text-white ${
									claimPhase === "shaking"
										? "animate-[wiggle_0.18s_linear_infinite]"
										: claimPhase === "burst"
											? "animate-[claim-burst_0.55s_ease-out]"
											: ""
								}`}
								style={`background-color:${claimAccent};border-color:${claimAccent};`}
								onpointerdown={beginClaimHold}
								onpointerup={cancelClaimHold}
								onpointerleave={cancelClaimHold}
								onpointercancel={cancelClaimHold}
								onclick={handleClaimClick}
							>
								<span class="text-sm font-black tracking-[0.02em]">
									{market.isAuthenticated ? "Claim your daily drip" : "Sign in to claim your drip"}
								</span>
							</Button>
						</div>
						{#if market.isAuthenticated}
							<Button href="/create" class="bg-[color:var(--chart-2)] text-white hover:bg-[color:var(--chart-2)]/90">
								Create a bet
							</Button>
						{:else}
							<Button href="/auth?redirectTo=/" variant="outline" class="border-dashed">
								Sign in to create a bet
							</Button>
						{/if}
					</div>
				</Card.Content>
			</Card.Root>

			<Card.Root class="relative overflow-hidden border-border/60 bg-card/88 shadow-[0_20px_70px_rgba(28,32,51,0.12)] backdrop-blur">
				<div class={market.isAuthenticated ? "" : "pointer-events-none blur-sm saturate-50"}>
					<Card.Header class="space-y-3">
					<div class="flex items-center justify-between gap-3">
						<Badge variant="outline">Office pulse</Badge>
						<div class="rounded-none border border-border bg-secondary p-2">
							<Trophy size={18} />
						</div>
					</div>
					<Card.Title class="text-3xl leading-none font-black tracking-[-0.06em]">
						Your token treasury
					</Card.Title>
					<Card.Description class="text-sm leading-6">
						Daily drip: {DAILY_DRIP} spark tokens. Miss the day and it is gone, so the real
						game here is keeping your streak alive.
					</Card.Description>
					</Card.Header>
					<Card.Content class="space-y-5">
					<div class="grid gap-4 sm:grid-cols-2">
						<div class="border border-border bg-background/70 p-4">
							<p class="text-[11px] uppercase tracking-[0.24em] text-muted-foreground">Current streak</p>
							<p class="mt-2 text-3xl font-black tracking-[-0.06em]">{market.claimStreak}</p>
							<p class="mt-2 text-xs text-muted-foreground">
								{market.claimStreak === 1 ? "day in a row" : "days in a row"}
							</p>
						</div>
						<div class="border border-border bg-background/70 p-4">
							<p class="text-[11px] uppercase tracking-[0.24em] text-muted-foreground">Today's status</p>
							<p class="mt-2 text-3xl font-black tracking-[-0.06em]">
								{!market.isAuthenticated ? "Locked" : pendingDrip > 0 ? "Ready" : "Claimed"}
							</p>
							<p class="mt-2 text-xs text-muted-foreground">
								{!market.isAuthenticated
									? "Sign in on the auth page to unlock your daily drip"
									: pendingDrip > 0
									? "Click to claim instantly, or press and hold for the dramatic version"
									: "Treasury is quiet until tomorrow"}
							</p>
						</div>
					</div>

					<Separator />

					<div class="grid gap-4 sm:grid-cols-3">
						<div class="space-y-1">
							<p class="text-[11px] uppercase tracking-[0.24em] text-muted-foreground">Total ever claimed</p>
							<p class="text-xl font-black tracking-[-0.05em]">{market.totalClaimed.toLocaleString()}</p>
						</div>
						<div class="space-y-1">
							<p class="text-[11px] uppercase tracking-[0.24em] text-muted-foreground">Best streak</p>
							<p class="text-xl font-black tracking-[-0.05em]">{market.bestClaimStreak}</p>
							<p class="text-xs text-muted-foreground">
								{market.bestClaimStreak === 1 ? "day" : "days"}
							</p>
						</div>
						<div class="space-y-1">
							<p class="text-[11px] uppercase tracking-[0.24em] text-muted-foreground">Hottest pool</p>
							<p class="text-xl font-black tracking-[-0.05em]">
								{hottestBet ? hottestBet.pool.toLocaleString() : "0"} tokens
							</p>
							<p class="text-xs text-muted-foreground">
								{#if hottestBet}
									<a
										href={`/bets/${hottestBet.id}`}
										class="font-medium text-foreground transition-opacity hover:opacity-70 focus-visible:opacity-70"
									>
										{hottestBet.title}
									</a>
								{:else}
									Launch a bet to kick things off.
								{/if}
							</p>
						</div>
					</div>

					</Card.Content>
				</div>

				{#if !market.isAuthenticated}
					<div class="absolute inset-0 flex items-center justify-center bg-background/25 backdrop-blur-[1px]">
						<div class="border border-border/80 bg-card/95 px-5 py-4 text-center shadow-[0_12px_35px_rgba(0,0,0,0.14)]">
							<div class="mx-auto flex size-10 items-center justify-center border border-border bg-secondary">
								<LockSimple size={18} />
							</div>
							<p class="mt-3 text-sm font-black uppercase tracking-[0.18em]">Office pulse locked</p>
							<p class="mt-2 max-w-xs text-xs leading-5 text-muted-foreground">
								Sign in or register to reveal your treasury stats and daily drip status.
							</p>
						</div>
					</div>
				{/if}
			</Card.Root>
		</section>

		<section class="grid gap-4">
			<div class="flex flex-wrap items-end justify-between gap-3">
				<div class="space-y-2">
					<Badge class="bg-[color:var(--chart-1)]/14 text-[color:var(--chart-1)] hover:bg-[color:var(--chart-1)]/14">
						Hottest bets
					</Badge>
					<h2 class="text-3xl leading-none font-black tracking-[-0.06em]">Most active markets</h2>
					<p class="max-w-2xl text-sm leading-6 text-muted-foreground">
						The home page now surfaces the bets with the biggest token pools first, so the
						most active office debates are immediately visible.
					</p>
				</div>
				<Button href="/bets" variant="outline">Browse all bets</Button>
			</div>

			<div class="grid gap-4">
				{#each hottestBets as bet (bet.id)}
					<BetMarketCard
						bet={bet}
						wallet={market.wallet}
						currentUserId={market.currentUserId}
						onWager={handlePlaceWager}
						onResolve={handleSettleBet}
						onCancel={handleCancelBet}
						href={`/bets/${bet.id}`}
					/>
				{:else}
					<Card.Root class="border-dashed border-border bg-card/80 xl:col-span-3">
						<Card.Content class="flex flex-col items-center gap-3 p-10 text-center">
							<Sparkle size={24} />
							<p class="text-xl font-black tracking-[-0.04em]">No hot bets yet.</p>
							<p class="max-w-xl text-sm leading-6 text-muted-foreground">
								Start the first market on the create page, then the busiest bets will appear
								here automatically.
							</p>
							<Button href="/create">Open the create page</Button>
						</Card.Content>
					</Card.Root>
				{/each}
			</div>
		</section>

	</div>
</div>

{#if toast}
	<div class="fixed right-4 bottom-4 z-50 border border-border bg-card px-4 py-3 text-sm shadow-2xl md:right-6 md:bottom-6">
		{toast}
	</div>
{/if}

{#if revealedDrip > 0}
	<div class="pointer-events-none fixed inset-0 z-40 overflow-hidden">
		<div class="absolute inset-0 animate-[screen-spark_1.1s_ease-out] bg-[radial-gradient(circle_at_center,_rgba(255,241,163,0.34),_rgba(255,241,163,0.14)_22%,_transparent_62%)]"></div>
		<div class="absolute inset-0 animate-[screen-rays_1.1s_ease-out] bg-[conic-gradient(from_0deg_at_50%_50%,_rgba(255,244,173,0.0)_0deg,_rgba(255,244,173,0.34)_18deg,_rgba(255,244,173,0.0)_36deg,_rgba(255,244,173,0.0)_72deg,_rgba(255,244,173,0.24)_90deg,_rgba(255,244,173,0.0)_108deg,_rgba(255,244,173,0.0)_180deg,_rgba(255,244,173,0.28)_198deg,_rgba(255,244,173,0.0)_216deg,_rgba(255,244,173,0.0)_288deg,_rgba(255,244,173,0.24)_306deg,_rgba(255,244,173,0.0)_324deg,_rgba(255,244,173,0.0)_360deg)]"></div>
		<div class="absolute inset-0 grid place-items-center">
			<div class="animate-[claim-float_1.1s_ease-out] border border-[color:var(--chart-3)]/45 bg-background/74 px-8 py-6 text-center shadow-[0_30px_90px_rgba(255,208,77,0.18)] backdrop-blur-sm">
				<p class="text-[11px] uppercase tracking-[0.24em] text-muted-foreground">Spark burst</p>
				<p class="mt-3 text-5xl leading-none font-black tracking-[-0.08em] text-[color:var(--chart-4)] md:text-7xl">
					+{revealedDrip.toLocaleString()}
				</p>
				<p class="mt-3 text-sm uppercase tracking-[0.24em] text-muted-foreground">tokens secured</p>
			</div>
		</div>
	</div>
{/if}
