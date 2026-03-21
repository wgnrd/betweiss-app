<svelte:options runes={true} />

<script lang="ts">
	import { onMount } from "svelte";
	import { getCachedMarketState, loadMarketState, placeWager, settleBet } from "$lib/backend.js";
	import BetMarketCard from "$lib/components/bet-market-card.svelte";
	import { Badge } from "$lib/components/ui/badge/index.js";
	import { Button } from "$lib/components/ui/button/index.js";
	import * as Card from "$lib/components/ui/card/index.js";
	import ClockCountdown from "phosphor-svelte/lib/ClockCountdown";
	import FireSimple from "phosphor-svelte/lib/FireSimple";
	import Sparkle from "phosphor-svelte/lib/Sparkle";
	import Trophy from "phosphor-svelte/lib/Trophy";
	import type { MarketState } from "$lib/market.js";
	import {
		CREATION_BONUS,
		ENGAGEMENT_BONUS,
		ENGAGEMENT_WAGER_TARGET,
		SETTLEMENT_BONUS,
		countCommunityWagers,
		getCreatorNetPosition,
		getCreatorRewardTotal,
		getEngagementProgress,
		getTotalPool
	} from "$lib/market.js";

	let loaded = $state(false);
	let market: MarketState = $state(getCachedMarketState());
	let toast = $state("");
	let toastTimer: number | undefined;

	let myBets = $derived(
		[...market.bets]
			.filter((bet) => bet.creatorId === market.currentUserId)
			.sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime())
	);
	let readyToSettle = $derived(
		myBets.filter((bet) => new Date(bet.closesAt).getTime() < Date.now() && !bet.resolvedAt)
	);
	let stillOpen = $derived(
		myBets.filter((bet) => new Date(bet.closesAt).getTime() >= Date.now() && !bet.resolvedAt)
	);
	let settled = $derived(myBets.filter((bet) => Boolean(bet.resolvedAt)));
	let totalManagedPool = $derived(myBets.reduce((sum, bet) => sum + getTotalPool(bet), 0));
	let totalCreatorRewards = $derived(myBets.reduce((sum, bet) => sum + getCreatorRewardTotal(bet), 0));
	let totalNetPosition = $derived(myBets.reduce((sum, bet) => sum + getCreatorNetPosition(bet), 0));

	onMount(() => {
		void refreshMarket();
	});

	function showToast(message: string) {
		toast = message;
		window.clearTimeout(toastTimer);
		toastTimer = window.setTimeout(() => {
			toast = "";
		}, 2400);
	}

	async function refreshMarket() {
		try {
			market = await loadMarketState();
		} catch (error) {
			showToast(error instanceof Error ? error.message : "Could not load your creator markets.");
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
</script>

<svelte:head>
	<title>Betweiss | My Bets</title>
	<meta
		name="description"
		content="Markets you created, with a clear queue for bets that are ready to settle."
	/>
</svelte:head>

<div class="min-h-screen bg-[radial-gradient(circle_at_top_left,_rgba(252,201,91,0.2),_transparent_24%),radial-gradient(circle_at_top_right,_rgba(120,196,255,0.16),_transparent_24%),linear-gradient(180deg,_var(--background)_0%,_color-mix(in_oklab,var(--background)_86%,white)_100%)]">
	<div class="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 md:px-6 lg:px-8">
		<section class="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
			<Card.Root class="border-border/60 bg-card/90 shadow-[0_20px_70px_rgba(28,32,51,0.12)] backdrop-blur">
				<Card.Content class="space-y-6 p-6 md:p-8">
					<div class="flex flex-wrap items-center gap-3">
						<Badge class="bg-[color:var(--chart-4)]/15 text-[color:var(--chart-4)] hover:bg-[color:var(--chart-4)]/15">
							Creator cockpit
						</Badge>
						<Badge variant="outline">{market.isAuthenticated ? "Your market queue" : "Sign-in required"}</Badge>
					</div>

					<div class="space-y-4">
						<h1 class="max-w-4xl text-4xl leading-none font-black tracking-[-0.06em] md:text-6xl">
							Your markets, with the settlement queue up front.
						</h1>
						<p class="max-w-2xl text-sm leading-6 text-muted-foreground md:text-base">
							This page focuses on bets you created, especially the ones that have closed and
							are waiting for you to pick the winning side.
						</p>
						<p class="max-w-2xl text-sm leading-6 text-muted-foreground">
							Creator rewards: {CREATION_BONUS} on launch, {ENGAGEMENT_BONUS} after {ENGAGEMENT_WAGER_TARGET}
							outside wagers, and {SETTLEMENT_BONUS} when you settle the market. Hit the engagement
							target and your full starter seed comes back at settlement too.
						</p>
						{#if !market.isAuthenticated && loaded}
							<p class="max-w-2xl text-sm leading-6 text-muted-foreground">
								Sign in on the auth page to load your creator dashboard and settlement queue.
							</p>
						{/if}
					</div>

					{#if readyToSettle.length > 0}
						<div class="border border-dashed border-[color:var(--chart-4)]/45 bg-[color:var(--chart-4)]/8 p-4 text-sm leading-6">
							<span class="font-semibold text-foreground">{readyToSettle.length}</span> market{readyToSettle.length === 1 ? "" : "s"} ready to settle right now.
						</div>
					{:else}
						<div class="border border-border bg-background/70 p-4 text-sm leading-6 text-muted-foreground">
							Nothing is waiting for settlement at the moment. Your closed creator markets will
							stack here once their deadline passes.
						</div>
					{/if}
				</Card.Content>
			</Card.Root>

			<div class="grid gap-4 sm:grid-cols-3 xl:grid-cols-1">
				<Card.Root class="border-border/60 bg-card/88">
					<Card.Content class="flex items-start justify-between p-5">
						<div class="space-y-2">
							<p class="text-[11px] uppercase tracking-[0.24em] text-muted-foreground">Ready to settle</p>
							<p class="text-3xl font-black tracking-[-0.05em]">{readyToSettle.length}</p>
						</div>
						<FireSimple size={20} />
					</Card.Content>
				</Card.Root>
				<Card.Root class="border-border/60 bg-card/88">
					<Card.Content class="flex items-start justify-between p-5">
						<div class="space-y-2">
							<p class="text-[11px] uppercase tracking-[0.24em] text-muted-foreground">Still open</p>
							<p class="text-3xl font-black tracking-[-0.05em]">{stillOpen.length}</p>
						</div>
						<ClockCountdown size={20} />
					</Card.Content>
				</Card.Root>
				<Card.Root class="border-border/60 bg-card/88">
					<Card.Content class="flex items-start justify-between p-5">
						<div class="space-y-2">
							<p class="text-[11px] uppercase tracking-[0.24em] text-muted-foreground">Managed pool</p>
							<p class="text-3xl font-black tracking-[-0.05em]">{totalManagedPool.toLocaleString()}</p>
						</div>
						<Trophy size={20} />
					</Card.Content>
				</Card.Root>
				<Card.Root class="border-border/60 bg-card/88 sm:col-span-3 xl:col-span-1">
					<Card.Content class="flex items-start justify-between p-5">
						<div class="space-y-2">
							<p class="text-[11px] uppercase tracking-[0.24em] text-muted-foreground">Rewards earned</p>
							<p class="text-3xl font-black tracking-[-0.05em]">{totalCreatorRewards.toLocaleString()}</p>
						</div>
						<Trophy size={20} />
					</Card.Content>
				</Card.Root>
				<Card.Root class="border-border/60 bg-card/88 sm:col-span-3 xl:col-span-1">
					<Card.Content class="flex items-start justify-between p-5">
						<div class="space-y-2">
							<p class="text-[11px] uppercase tracking-[0.24em] text-muted-foreground">Net creator gain</p>
							<p class="text-3xl font-black tracking-[-0.05em]">{totalNetPosition.toLocaleString()}</p>
						</div>
						<Trophy size={20} />
					</Card.Content>
				</Card.Root>
			</div>
		</section>

		<section class="grid gap-6">
			{#if readyToSettle.length > 0}
				<div class="space-y-3">
					<div class="flex items-end justify-between gap-3">
						<div class="space-y-2">
							<Badge class="bg-[color:var(--chart-4)]/15 text-[color:var(--chart-4)] hover:bg-[color:var(--chart-4)]/15">
								Settle now
							</Badge>
							<h2 class="text-3xl leading-none font-black tracking-[-0.06em]">Closed markets waiting on your call</h2>
						</div>
					</div>

						<div class="grid gap-4">
							{#each readyToSettle as bet (bet.id)}
								<div class="space-y-2">
									<BetMarketCard
										bet={bet}
										wallet={market.wallet}
										currentUserId={market.currentUserId}
										onWager={handlePlaceWager}
										onResolve={handleSettleBet}
									/>
									<div class="grid gap-2 border border-border bg-background/70 p-3 text-xs text-muted-foreground">
										<p>
											Rewards earned here: {getCreatorRewardTotal(bet).toLocaleString()} tokens.
											Net position: {getCreatorNetPosition(bet).toLocaleString()}.
										</p>
										<p>
											Engagement progress: {getEngagementProgress(bet)}/{ENGAGEMENT_WAGER_TARGET}
											outside wagers.
										</p>
										<p>
											{bet.engagementBonusAwarded
												? "Engagement unlocked. Settling this market will also refund your full seed."
												: `${ENGAGEMENT_WAGER_TARGET - getEngagementProgress(bet)} more outside wager${ENGAGEMENT_WAGER_TARGET - getEngagementProgress(bet) === 1 ? "" : "s"} needed to unlock the seed refund and engagement bonus.`}
										</p>
									</div>
								</div>
							{/each}
						</div>
				</div>
			{/if}

			{#if stillOpen.length > 0}
				<div class="space-y-3">
					<div class="space-y-2">
						<Badge variant="outline">Still cooking</Badge>
						<h2 class="text-3xl leading-none font-black tracking-[-0.06em]">Open markets you launched</h2>
					</div>

						<div class="grid gap-4">
							{#each stillOpen as bet (bet.id)}
								<div class="space-y-2">
									<BetMarketCard
										bet={bet}
										wallet={market.wallet}
										currentUserId={market.currentUserId}
										onWager={handlePlaceWager}
										onResolve={handleSettleBet}
									/>
									<div class="grid gap-2 border border-border bg-background/70 p-3 text-xs text-muted-foreground">
										<p>
											Rewards earned here: {getCreatorRewardTotal(bet).toLocaleString()} tokens.
											Net position: {getCreatorNetPosition(bet).toLocaleString()}.
										</p>
										<p>
											Engagement progress: {getEngagementProgress(bet)}/{ENGAGEMENT_WAGER_TARGET}
											outside wagers.
										</p>
										<p>
											{bet.engagementBonusAwarded
												? "Engagement unlocked. Once the market closes and you settle it, your full seed will be refunded."
												: `${ENGAGEMENT_WAGER_TARGET - getEngagementProgress(bet)} more outside wager${ENGAGEMENT_WAGER_TARGET - getEngagementProgress(bet) === 1 ? "" : "s"} needed to unlock the seed refund and engagement bonus.`}
										</p>
									</div>
								</div>
							{/each}
						</div>
				</div>
			{/if}

			{#if settled.length > 0}
				<div class="space-y-3">
					<div class="space-y-2">
						<Badge variant="outline">Archive</Badge>
						<h2 class="text-3xl leading-none font-black tracking-[-0.06em]">Settled creator markets</h2>
					</div>

						<div class="grid gap-4">
							{#each settled as bet (bet.id)}
								<div class="space-y-2">
									<BetMarketCard
										bet={bet}
										wallet={market.wallet}
										currentUserId={market.currentUserId}
										onWager={handlePlaceWager}
										onResolve={handleSettleBet}
									/>
									<div class="grid gap-2 border border-border bg-background/70 p-3 text-xs text-muted-foreground">
										<p>
											Rewards earned here: {getCreatorRewardTotal(bet).toLocaleString()} tokens.
											Net position: {getCreatorNetPosition(bet).toLocaleString()}.
										</p>
										<p>
											Engagement progress: {countCommunityWagers(bet)}/{ENGAGEMENT_WAGER_TARGET}
											outside wagers.
										</p>
										<p>
											{bet.seedRefundAwarded
												? `Seed refunded: ${(bet.creatorSeedAmount ?? 0).toLocaleString()} tokens returned after engagement.`
												: "Seed refund was not unlocked on this market."}
										</p>
									</div>
								</div>
							{/each}
						</div>
				</div>
			{/if}

			{#if myBets.length === 0}
				<Card.Root class="border-dashed border-border bg-card/80">
					<Card.Content class="flex flex-col items-center gap-3 p-10 text-center">
						<Sparkle size={24} />
						<p class="text-xl font-black tracking-[-0.04em]">You haven't created any bets yet.</p>
						<p class="max-w-xl text-sm leading-6 text-muted-foreground">
							Launch your first market, then this page will become your control center for open
							and ready-to-settle bets.
						</p>
						<Button href="/create">Create a bet</Button>
					</Card.Content>
				</Card.Root>
			{/if}
		</section>
	</div>
</div>

{#if toast}
	<div class="fixed right-4 bottom-4 z-50 border border-border bg-card px-4 py-3 text-sm shadow-2xl md:right-6 md:bottom-6">
		{toast}
	</div>
{/if}
