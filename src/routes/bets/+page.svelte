<svelte:options runes={true} />

<script lang="ts">
	import { onMount } from "svelte";
	import { cancelBet, getCachedMarketState, loadMarketState, placeWager, settleBet } from "$lib/backend.js";
	import BetMarketCard from "$lib/components/bet-market-card.svelte";
	import { Badge } from "$lib/components/ui/badge/index.js";
	import { Button } from "$lib/components/ui/button/index.js";
	import * as Card from "$lib/components/ui/card/index.js";
	import ChartBar from "phosphor-svelte/lib/ChartBar";
	import ClockCountdown from "phosphor-svelte/lib/ClockCountdown";
	import Coins from "phosphor-svelte/lib/Coins";
	import Sparkle from "phosphor-svelte/lib/Sparkle";
	import type { MarketState } from "$lib/market.js";
	import { getTotalPool } from "$lib/market.js";

	type BetOrder = "newest" | "hottest" | "joined";

	let loaded = $state(false);
	let market: MarketState = $state(getCachedMarketState());
	let toast = $state("");
	let toastTimer: number | undefined;
	let order = $state<BetOrder>("newest");
	let showClosedBets = $state(false);
	let allBets = $derived.by(() => {
		const bets = [...market.bets].filter((bet) => {
			if (showClosedBets) {
				return true;
			}

			return new Date(bet.closesAt).getTime() >= Date.now() && !bet.resolvedAt;
		});

		if (order === "joined") {
			return bets
				.filter((bet) =>
					bet.options.some((option) =>
						option.wagers.some((wager) => wager.bettorId === market.currentUserId)
					)
				)
				.sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime());
		}

		if (order === "hottest") {
			return bets.sort((left, right) => {
				const poolDifference = getTotalPool(right) - getTotalPool(left);
				if (poolDifference !== 0) {
					return poolDifference;
				}

				return new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime();
			});
		}

		return bets.sort(
			(left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()
		);
	});
	let openCount = $derived(
		market.bets.filter((bet) => new Date(bet.closesAt).getTime() >= Date.now()).length
	);
	let closedCount = $derived(
		market.bets.filter((bet) => new Date(bet.closesAt).getTime() < Date.now() || Boolean(bet.resolvedAt)).length
	);
	let totalPoolAcrossBets = $derived(market.bets.reduce((sum, bet) => sum + getTotalPool(bet), 0));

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
	<title>Betweiss | All Bets</title>
	<meta
		name="description"
		content="Overview of all active and closed Betweiss bets, including market size and crowd-driven odds."
	/>
</svelte:head>

<div class="min-h-screen bg-[radial-gradient(circle_at_top_left,_rgba(120,196,255,0.18),_transparent_24%),radial-gradient(circle_at_top_right,_rgba(252,201,91,0.22),_transparent_24%),linear-gradient(180deg,_var(--background)_0%,_color-mix(in_oklab,var(--background)_88%,white)_100%)]">
	<div class="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 md:px-6 lg:px-8">
		<section class="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
			<Card.Root class="border-border/60 bg-card/90 shadow-[0_20px_70px_rgba(28,32,51,0.12)] backdrop-blur">
				<Card.Content class="space-y-6 p-6 md:p-8">
					<div class="flex flex-wrap items-center gap-3">
						<Badge class="bg-[color:var(--chart-1)]/14 text-[color:var(--chart-1)] hover:bg-[color:var(--chart-1)]/14">
							Bets overview
						</Badge>
						<Badge variant="outline">{market.isAuthenticated ? "Live board" : "Read-only board"}</Badge>
					</div>

					<div class="space-y-4">
						<h1 class="max-w-4xl text-4xl leading-none font-black tracking-[-0.06em] md:text-6xl">
							Every office prediction, in one fast scan.
						</h1>
						<p class="max-w-2xl text-sm leading-6 text-muted-foreground md:text-base">
							This page gives you the full board, but keeps older markets tucked away unless you
							ask for them.
						</p>
						{#if !market.isAuthenticated && loaded}
							<p class="max-w-2xl text-sm leading-6 text-muted-foreground">
								Sign in on the auth page to place wagers, claim tokens, and track your personal positions.
							</p>
						{/if}
					</div>
				</Card.Content>
			</Card.Root>

			<div class="grid gap-4 sm:grid-cols-3 xl:grid-cols-1">
				<Card.Root class="border-border/60 bg-card/88">
					<Card.Content class="flex items-start justify-between p-5">
						<div class="space-y-2">
							<p class="text-[11px] uppercase tracking-[0.24em] text-muted-foreground">All bets</p>
							<p class="text-3xl font-black tracking-[-0.05em]">{allBets.length}</p>
						</div>
						<ChartBar size={20} />
					</Card.Content>
				</Card.Root>
				<Card.Root class="border-border/60 bg-card/88">
					<Card.Content class="flex items-start justify-between p-5">
						<div class="space-y-2">
							<p class="text-[11px] uppercase tracking-[0.24em] text-muted-foreground">Still open</p>
							<p class="text-3xl font-black tracking-[-0.05em]">{openCount}</p>
						</div>
						<ClockCountdown size={20} />
					</Card.Content>
				</Card.Root>
				<Card.Root class="border-border/60 bg-card/88">
					<Card.Content class="flex items-start justify-between p-5">
						<div class="space-y-2">
							<p class="text-[11px] uppercase tracking-[0.24em] text-muted-foreground">Total pool</p>
							<p class="text-3xl font-black tracking-[-0.05em]">{totalPoolAcrossBets.toLocaleString()}</p>
						</div>
						<Coins size={20} />
					</Card.Content>
				</Card.Root>
			</div>
		</section>

		<section class="grid gap-4">
			<div class="flex flex-wrap items-end justify-between gap-3">
				<div class="space-y-2">
					<Badge variant="outline">Sort board</Badge>
					<h2 class="text-3xl leading-none font-black tracking-[-0.06em]">Choose how to scan the markets</h2>
				</div>

				<div class="flex flex-wrap gap-2">
					<Button variant={order === "newest" ? "default" : "outline"} size="sm" onclick={() => (order = "newest")}>
						Newest
					</Button>
					<Button variant={order === "hottest" ? "default" : "outline"} size="sm" onclick={() => (order = "hottest")}>
						Hottest
					</Button>
					<Button variant={order === "joined" ? "default" : "outline"} size="sm" onclick={() => (order = "joined")}>
						I have bettet on
					</Button>
					<Button
						variant={showClosedBets ? "default" : "outline"}
						size="sm"
						onclick={() => (showClosedBets = !showClosedBets)}
					>
						{showClosedBets ? "Hide closed bets" : "Show closed bets"}
					</Button>
				</div>
			</div>

			{#each allBets as bet (bet.id)}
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
				<Card.Root class="border-dashed border-border bg-card/80">
					<Card.Content class="flex flex-col items-center gap-3 p-10 text-center">
						<Sparkle size={24} />
						<p class="text-xl font-black tracking-[-0.04em]">
							{order === "joined"
								? "You haven't joined any bets yet."
								: showClosedBets
									? "No bets yet."
									: "No active bets right now."}
						</p>
						<p class="max-w-xl text-sm leading-6 text-muted-foreground">
							{order === "joined"
								? "Place a wager on any market and it will show up here for quick revisit."
								: showClosedBets
									? "Head back to the home page and launch the first company bet to populate this overview."
									: "Turn on closed bets to browse older markets, or launch a fresh one to start the board again."}
						</p>
					</Card.Content>
				</Card.Root>
			{/each}
		</section>
	</div>
</div>

{#if toast}
	<div class="fixed right-4 bottom-4 z-50 border border-border bg-card px-4 py-3 text-sm shadow-2xl md:right-6 md:bottom-6">
		{toast}
	</div>
{/if}
