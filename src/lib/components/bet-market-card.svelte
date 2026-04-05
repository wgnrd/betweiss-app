<svelte:options runes={true} />

<script lang="ts">
	import { onMount } from "svelte";
	import { goto } from "$app/navigation";
	import { page } from "$app/state";
	import { Badge } from "$lib/components/ui/badge/index.js";
	import { Button } from "$lib/components/ui/button/index.js";
	import { Input } from "$lib/components/ui/input/index.js";
	import { Progress } from "$lib/components/ui/progress/index.js";
	import * as Card from "$lib/components/ui/card/index.js";
	import Trash from "phosphor-svelte/lib/Trash";
	import {
		BURN_RATE,
		countWagersForBet,
		countWagersForOption,
		formatOdds,
		getShare,
		getTotalPool,
		getWinningOption,
		isBetCancelled,
		isUserExcludedFromBet,
		type Bet,
	} from "$lib/market.js";

	type WagerHandler = (betId: string, optionId: string, amount: number) => void;
	type ResolveHandler = (betId: string, optionId: string) => void;
	type CancelHandler = (betId: string) => void;

	let {
		bet,
		wallet,
		currentUserId,
		onWager,
		onResolve,
		onCancel,
		href = undefined,
		class: className = "",
	}: {
		bet: Bet;
		wallet: number;
		currentUserId: string | null;
		onWager: WagerHandler;
		onResolve: ResolveHandler;
		onCancel: CancelHandler;
		href?: string;
		class?: string;
	} = $props();

	let currentTime = $state<number | null>(null);
	let totalPool = $derived(getTotalPool(bet));
	let isClosed = $derived(currentTime !== null && new Date(bet.closesAt).getTime() < currentTime);
	let isGuest = $derived(!currentUserId);
	let isCreator = $derived(Boolean(currentUserId) && bet.creatorId === currentUserId);
	let isExcluded = $derived(isUserExcludedFromBet(bet, currentUserId));
	let isCancelled = $derived(isBetCancelled(bet));
	let winningOption = $derived(getWinningOption(bet));
	let isResolved = $derived(Boolean(bet.resolvedAt) || isCancelled);
	let defaultAmount = $derived(Math.max(Math.min(wallet, 50), 10).toString());
	let authHref = $derived("/auth?redirectTo=" + encodeURIComponent(page.url.pathname));

	function parseTimestamp(value: string | null | undefined) {
		if (typeof value !== "string" || value.trim() === "") {
			return null;
		}

		const normalized = value.includes("T") ? value : value.replace(" ", "T");
		const timestamp = Date.parse(normalized);

		if (!Number.isNaN(timestamp)) {
			return timestamp;
		}

		const utcTimestamp = Date.parse(`${normalized}Z`);
		return Number.isNaN(utcTimestamp) ? null : utcTimestamp;
	}

	function formatCloseDate(value: string | null | undefined) {
		const timestamp = parseTimestamp(value);

		if (timestamp === null) {
			return "Date unavailable";
		}

		return new Intl.DateTimeFormat("en-US", {
			month: "short",
			day: "numeric",
			year: "numeric",
			hour: "numeric",
			minute: "2-digit",
		}).format(timestamp);
	}

	onMount(() => {
		currentTime = Date.now();
	});

	function shouldIgnoreCardNavigation(target: EventTarget | null) {
		return target instanceof HTMLElement
			&& Boolean(target.closest("a, button, input, select, textarea, form, [role='button'], [data-no-card-nav]"));
	}

	function handleCardClick(event: MouseEvent) {
		if (!href || shouldIgnoreCardNavigation(event.target)) {
			return;
		}

		void goto(href);
	}

	function handleCardKeydown(event: KeyboardEvent) {
		if (!href || event.defaultPrevented) {
			return;
		}

		if (event.key !== "Enter" && event.key !== " ") {
			return;
		}

		event.preventDefault();
		void goto(href);
	}
</script>

<Card.Root
	class={`border-border/60 bg-card/88 shadow-[0_14px_40px_rgba(28,32,51,0.08)] ${href ? "cursor-pointer transition-shadow hover:shadow-[0_18px_48px_rgba(28,32,51,0.14)]" : ""} ${className}`}
	role={href ? "link" : undefined}
	tabindex={href ? 0 : undefined}
	onclick={handleCardClick}
	onkeydown={handleCardKeydown}
>
	<Card.Header class="gap-4">
		<div class="flex flex-wrap items-start justify-between gap-3">
			<div class="space-y-3">
				<div class="flex flex-wrap items-center gap-2">
					<Badge variant="outline">{bet.category}</Badge>
					<Badge variant={isClosed ? "secondary" : "default"}>
						{isCancelled ? "Cancelled" : isResolved ? "Settled" : isClosed ? "Closed" : "Open"}
					</Badge>
					<Badge variant="outline">By {bet.createdBy}</Badge>
					<Badge variant="outline">{formatCloseDate(bet.closesAt)}</Badge>
					{#if bet.excludedUserIds.length > 0}
						<Badge variant="outline">
							{bet.excludedUserIds.length} excluded
						</Badge>
					{/if}
				</div>
				<Card.Title class="text-2xl leading-none font-black tracking-[-0.05em]">
					{bet.title}
				</Card.Title>
				<Card.Description class="max-w-3xl text-sm leading-6">
					{bet.description}
				</Card.Description>
			</div>

			<div class="min-w-44 border border-border bg-background/70 p-4">
				<p class="text-[11px] uppercase tracking-[0.24em] text-muted-foreground">Market size</p>
				<p class="mt-2 text-2xl font-black tracking-[-0.05em]">{totalPool.toLocaleString()}</p>
				<p class="mt-1 text-xs text-muted-foreground">
					{countWagersForBet(bet)} total wagers
				</p>
				{#if isCreator && !isResolved}
					<Button
						type="button"
						variant="outline"
						class="mt-4 w-full border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
						onclick={() => {
							onCancel(bet.id);
						}}
					>
						<Trash size={16} />
						Cancel bet
					</Button>
				{/if}
			</div>
		</div>
	</Card.Header>

	<Card.Content class="grid gap-4 lg:grid-cols-2">
		{#if isResolved}
			<div class="border border-border bg-background/70 p-4 text-sm leading-6 text-muted-foreground lg:col-span-2">
				{#if isCancelled}
					This market was cancelled. Burned {(bet.burnedOnSettlement ?? 0).toLocaleString()} tokens before refunds.
				{:else}
					Winner: <span class="font-semibold text-foreground">{winningOption?.name}</span>. Burned {(bet.burnedOnSettlement ?? 0).toLocaleString()} tokens before payouts.
				{/if}
			</div>
		{:else if isGuest}
			<div class="border border-dashed border-border bg-background/70 p-4 text-sm leading-6 text-muted-foreground lg:col-span-2">
				Read-only mode. Sign in to back a side, but you can inspect every market from here.
			</div>
		{:else if isCreator && !isClosed}
			<div class="border border-dashed border-border bg-background/70 p-4 text-sm leading-6 text-muted-foreground lg:col-span-2">
				You created this market, so you can seed it but you cannot place wagers on either side. If the bet becomes invalid, you can cancel it from the top-right action.
			</div>
		{:else if isExcluded}
			<div class="border border-dashed border-border bg-background/70 p-4 text-sm leading-6 text-muted-foreground lg:col-span-2">
				The creator excluded you from this market, so you can follow it but you cannot place wagers.
			</div>
		{:else if isCreator && isClosed}
			<div class="border border-dashed border-border bg-background/70 p-4 text-sm leading-6 text-muted-foreground lg:col-span-2">
				Market closed. Pick the winning side below to settle the pool, or cancel it if there is no fair winner. Both paths burn {Math.round(BURN_RATE * 100)}%.
			</div>
		{:else if isClosed}
			<div class="border border-dashed border-border bg-background/70 p-4 text-sm leading-6 text-muted-foreground lg:col-span-2">
				This market is closed and waiting for its creator to settle the winning side.
			</div>
		{/if}

		{#each bet.options as option (option.id)}
			{@const share = getShare(option, totalPool)}
			<div class="space-y-4 border border-border bg-background/75 p-4">
				<div class="flex items-start justify-between gap-3">
					<div class="space-y-2">
						<p class="text-lg leading-none font-black tracking-[-0.04em]">{option.name}</p>
						<p class="text-[11px] uppercase tracking-[0.22em] text-muted-foreground">
							{share}% of this market
						</p>
					</div>
					<Badge class="bg-[color:var(--chart-3)]/18 text-[color:var(--foreground)] hover:bg-[color:var(--chart-3)]/18">
						{isResolved && winningOption?.id === option.id ? "Winner" : formatOdds(option, totalPool)}
					</Badge>
				</div>

				<Progress
					class="h-2 bg-[color:var(--chart-1)]/12 [&_[data-slot='progress-indicator']]:bg-[color:var(--chart-1)]"
					value={Math.max(share, totalPool > 0 ? 4 : 0)}
				/>

				<div class="flex items-center justify-between gap-4 text-sm">
					<p class="text-muted-foreground">{option.total.toLocaleString()} tokens backed</p>
					<p class="font-medium">{countWagersForOption(option)} wagers</p>
				</div>

				<form
					class="flex flex-col gap-3 sm:flex-row"
					onsubmit={(event) => {
						event.preventDefault();
						const formData = new FormData(event.currentTarget as HTMLFormElement);
						onWager(bet.id, option.id, Number(formData.get("amount") ?? 0));
					}}
				>
					<Input
						name="amount"
						type="number"
						min="10"
						step="10"
						value={defaultAmount}
						disabled={isGuest || isClosed || isCreator || isResolved || isExcluded}
						class="sm:max-w-28"
					/>
					{#if isGuest}
						<Button href={authHref} variant="outline" class="w-full sm:w-auto">
							Sign in to bet
						</Button>
					{:else}
						<Button
							type="submit"
							variant="outline"
							disabled={isClosed || isCreator || isResolved || isExcluded}
							class="w-full sm:w-auto"
						>
							{isResolved
								? "Settled"
								: isClosed
									? "Closed"
									: isExcluded
										? "Excluded from market"
									: isCreator
										? "Creators can't bet"
										: "Back this side"}
						</Button>
					{/if}
					{#if isCreator && isClosed && !isResolved}
						<Button
							type="button"
							class="w-full sm:w-auto"
							onclick={() => {
								onResolve(bet.id, option.id);
							}}
						>
							Settle winner
						</Button>
					{/if}
				</form>
			</div>
		{/each}
	</Card.Content>
</Card.Root>
