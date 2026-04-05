<svelte:options runes={true} />

<script lang="ts">
	import { onMount } from "svelte";
	import { page } from "$app/state";
	import { cancelBet, getCachedMarketState, loadMarketState, placeWager, settleBet } from "$lib/backend.js";
	import BetMarketCard from "$lib/components/bet-market-card.svelte";
	import { Badge } from "$lib/components/ui/badge/index.js";
	import { Button } from "$lib/components/ui/button/index.js";
	import * as Card from "$lib/components/ui/card/index.js";
	import Sparkle from "phosphor-svelte/lib/Sparkle";
	import type { Bet, MarketState } from "$lib/market.js";
	import { getTotalPool } from "$lib/market.js";

	let loaded = $state(false);
	let market: MarketState = $state(getCachedMarketState());
	let toast = $state("");
	let toastTimer: number | undefined;

	let bet = $derived<Bet | null>(market.bets.find((entry) => entry.id === page.params.id) ?? null);
	let relatedBets = $derived.by(() => {
		if (!bet) {
			return [];
		}

		return [...market.bets]
			.filter((entry) => entry.id !== bet.id && !entry.resolvedAt)
			.sort((left, right) => getTotalPool(right) - getTotalPool(left))
			.slice(0, 2);
	});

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
	<title>{bet ? `Betweiss | ${bet.title}` : "Betweiss | Bet not found"}</title>
	<meta
		name="description"
		content={bet
			? `Inspect the ${bet.title} market, current pool, and live odds.`
			: "This Betweiss market could not be found."}
	/>
</svelte:head>

<div class="min-h-screen bg-[radial-gradient(circle_at_top_left,_rgba(120,196,255,0.18),_transparent_24%),radial-gradient(circle_at_top_right,_rgba(252,201,91,0.22),_transparent_24%),linear-gradient(180deg,_var(--background)_0%,_color-mix(in_oklab,var(--background)_88%,white)_100%)]">
	<div class="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 md:px-6 lg:px-8">
		{#if bet}
			<BetMarketCard
				bet={bet}
				wallet={market.wallet}
				currentUserId={market.currentUserId}
				onWager={handlePlaceWager}
				onResolve={handleSettleBet}
				onCancel={handleCancelBet}
			/>

			{#if relatedBets.length > 0}
				<section class="mt-6 border-t border-border/60 pt-8 grid gap-4">
					<div class="space-y-2">
						<Badge class="bg-[color:var(--chart-1)]/14 text-[color:var(--chart-1)] hover:bg-[color:var(--chart-1)]/14">
							Keep browsing
						</Badge>
						<h2 class="text-3xl leading-none font-black tracking-[-0.06em]">Other active markets</h2>
					</div>

					<div class="grid gap-4">
						{#each relatedBets as relatedBet (relatedBet.id)}
							<BetMarketCard
								bet={relatedBet}
								wallet={market.wallet}
								currentUserId={market.currentUserId}
								onWager={handlePlaceWager}
								onResolve={handleSettleBet}
								onCancel={handleCancelBet}
								href={`/bets/${relatedBet.id}`}
							/>
						{/each}
					</div>
				</section>
			{/if}
		{:else if loaded}
			<Card.Root class="border-dashed border-border bg-card/80">
				<Card.Content class="flex flex-col items-center gap-3 p-10 text-center">
					<Sparkle size={24} />
					<p class="text-xl font-black tracking-[-0.04em]">This bet could not be found.</p>
					<p class="max-w-xl text-sm leading-6 text-muted-foreground">
						It may have been removed, or the link may be outdated.
					</p>
					<Button href="/bets">Browse all bets</Button>
				</Card.Content>
			</Card.Root>
		{/if}
	</div>
</div>

{#if toast}
	<div class="fixed right-4 bottom-4 z-50 border border-border bg-card px-4 py-3 text-sm shadow-2xl md:right-6 md:bottom-6">
		{toast}
	</div>
{/if}
