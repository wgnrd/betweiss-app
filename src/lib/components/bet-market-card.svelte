<svelte:options runes={true} />

<script lang="ts">
	import { Badge } from "$lib/components/ui/badge/index.js";
	import { Button } from "$lib/components/ui/button/index.js";
	import { Input } from "$lib/components/ui/input/index.js";
	import { Progress } from "$lib/components/ui/progress/index.js";
	import * as Card from "$lib/components/ui/card/index.js";
	import {
		BURN_RATE,
		formatOdds,
		getShare,
		getTotalPool,
		getWinningOption,
		type Bet
	} from "$lib/market.js";

	type WagerHandler = (betId: string, optionId: string, amount: number) => void;
	type ResolveHandler = (betId: string, optionId: string) => void;

	let {
		bet,
		wallet,
		currentUserId,
		onWager,
		onResolve,
		class: className = ""
	}: {
		bet: Bet;
		wallet: number;
		currentUserId: string | null;
		onWager: WagerHandler;
		onResolve: ResolveHandler;
		class?: string;
	} = $props();

	let totalPool = $derived(getTotalPool(bet));
	let isClosed = $derived(new Date(bet.closesAt).getTime() < Date.now());
	let isCreator = $derived(Boolean(currentUserId) && bet.creatorId === currentUserId);
	let winningOption = $derived(getWinningOption(bet));
	let isResolved = $derived(Boolean(bet.resolvedAt));
	let defaultAmount = $derived(Math.max(Math.min(wallet, 50), 10).toString());
</script>

<Card.Root class={`border-border/60 bg-card/88 shadow-[0_14px_40px_rgba(28,32,51,0.08)] ${className}`}>
	<Card.Header class="gap-4">
		<div class="flex flex-wrap items-start justify-between gap-3">
			<div class="space-y-3">
				<div class="flex flex-wrap items-center gap-2">
					<Badge variant="outline">{bet.category}</Badge>
					<Badge variant={isClosed ? "secondary" : "default"}>
						{isResolved ? "Settled" : isClosed ? "Closed" : "Open"}
					</Badge>
					<Badge variant="outline">By {bet.createdBy}</Badge>
					<Badge variant="outline">
						{new Date(bet.closesAt).toLocaleDateString(undefined, {
							month: "short",
							day: "numeric",
							year: "numeric"
						})}
					</Badge>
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
					{bet.options.reduce((sum, option) => sum + option.wagers.length, 0)} total wagers
				</p>
			</div>
		</div>
	</Card.Header>

	<Card.Content class="grid gap-4 lg:grid-cols-2">
		{#if isResolved}
			<div class="border border-border bg-background/70 p-4 text-sm leading-6 text-muted-foreground lg:col-span-2">
				Winner: <span class="font-semibold text-foreground">{winningOption?.name}</span>. Burned{" "}
				{(bet.burnedOnSettlement ?? 0).toLocaleString()} tokens before payouts.
			</div>
		{:else if isCreator && !isClosed}
			<div class="border border-dashed border-border bg-background/70 p-4 text-sm leading-6 text-muted-foreground lg:col-span-2">
				You created this market, so you can seed it but you cannot place wagers on either side.
			</div>
		{:else if isCreator && isClosed}
			<div class="border border-dashed border-border bg-background/70 p-4 text-sm leading-6 text-muted-foreground lg:col-span-2">
				Market closed. Pick the winning side below to settle the pool and burn {Math.round(BURN_RATE * 100)}% on payout.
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
					<p class="font-medium">{option.wagers.length} wagers</p>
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
						disabled={isClosed || isCreator || isResolved}
						class="sm:max-w-28"
					/>
					<Button
						type="submit"
						variant="outline"
						disabled={isClosed || isCreator || isResolved}
						class="w-full sm:w-auto"
					>
						{isResolved
							? "Settled"
							: isClosed
								? "Closed"
								: isCreator
									? "Creators can't bet"
									: "Back this side"}
					</Button>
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
