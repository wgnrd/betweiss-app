<svelte:options runes={true} />

<script lang="ts">
	import { browser } from "$app/environment";
	import { goto } from "$app/navigation";
	import { page } from "$app/state";
	import { onMount } from "svelte";
	import { Badge } from "$lib/components/ui/badge/index.js";
	import { Button } from "$lib/components/ui/button/index.js";
	import * as Card from "$lib/components/ui/card/index.js";
	import { Input } from "$lib/components/ui/input/index.js";
	import {
		getCachedCurrentUser,
		getCachedMarketState,
		getCurrentUser,
		loadMarketState,
		signIn,
		signOut,
		signUp,
	} from "$lib/backend.js";
	import {
		createDefaultState,
		getPendingDrip,
		getTotalPool,
		getWinningOption,
		type Bet,
	} from "$lib/market.js";

	let authMode = $state<"signin" | "signup">("signin");
	let authLoading = $state(false);
	let authError = $state("");
	let viewer = $state<Awaited<ReturnType<typeof getCurrentUser>>>(null);
	let market = $state(createDefaultState());
	let currentTime = $state<number | null>(null);
	let form = $state({
		displayName: "",
		email: "",
		password: "",
	});

	type ActivityItem = {
		id: string;
		type: "wager" | "market";
		title: string;
		detail: string;
		amountLabel: string;
		status: string;
		createdAt?: string | null;
	};

	const redirectTo = $derived(page.url.searchParams.get("redirectTo") || "/");

	function parseTimestamp(value: string | number | Date | null | undefined) {
		if (value instanceof Date) {
			const timestamp = value.getTime();
			return Number.isNaN(timestamp) ? null : timestamp;
		}

		if (typeof value === "number") {
			return Number.isFinite(value) ? value : null;
		}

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

	function formatActivityDate(value: string | null | undefined) {
		const timestamp = parseTimestamp(value);

		if (timestamp === null) {
			return "Date unavailable";
		}

		return new Intl.DateTimeFormat("en-US", {
			month: "short",
			day: "numeric",
			hour: "2-digit",
			minute: "2-digit",
			timeZone: "UTC",
		}).format(timestamp);
	}

	function isClosed(value: string | null | undefined) {
		const timestamp = parseTimestamp(value);
		return currentTime !== null && timestamp !== null && timestamp < currentTime;
	}

	const currentUserId = $derived(viewer?.id ?? market.currentUserId ?? null);
	const createdBets = $derived(
		currentUserId ? market.bets.filter((bet) => bet.creatorId === currentUserId) : []
	);
	const guestPreviewBets = $derived(
		[...market.bets]
			.filter((bet) => !bet.resolvedAt)
			.sort((left, right) => new Date(left.closesAt).getTime() - new Date(right.closesAt).getTime())
			.slice(0, 4)
	);
	const wagerEntries = $derived.by(() => {
		if (!currentUserId) {
			return [] as Array<{
				bet: Bet;
				optionId: string;
				optionName: string;
				wagerId: string;
				amount: number;
				createdAt: string;
			}>;
		}

		return market.bets.flatMap((bet) =>
			bet.options.flatMap((option) =>
				option.wagers
					.filter((wager) => wager.bettorId === currentUserId)
					.map((wager) => ({
						bet,
						optionId: option.id,
						optionName: option.name,
						wagerId: wager.id,
						amount: wager.amount,
						createdAt: wager.createdAt,
					}))
			)
		);
	});
	const joinedBetCount = $derived(new Set(wagerEntries.map((entry) => entry.bet.id)).size);
	const openPositions = $derived(
		wagerEntries.filter((entry) => !entry.bet.resolvedAt && !isClosed(entry.bet.closesAt))
	);
	const closedUnsettledPositions = $derived(
		wagerEntries.filter((entry) => !entry.bet.resolvedAt && isClosed(entry.bet.closesAt))
	);
	const settledPositions = $derived(wagerEntries.filter((entry) => Boolean(entry.bet.resolvedAt)));
	const tokensAtRisk = $derived(openPositions.reduce((sum, entry) => sum + entry.amount, 0));
	const pendingDrip = $derived(viewer ? getPendingDrip(viewer.lastClaimDay) : 0);
	const recentActivity = $derived.by(() => {
		const activities: ActivityItem[] = [];

		for (const bet of createdBets) {
			activities.push({
				id: `market-${bet.id}`,
				type: "market",
				title: bet.title,
				detail: `${bet.category} market created`,
				amountLabel: `${bet.creatorSeedAmount.toLocaleString()} seed`,
				status: bet.resolvedAt ? "Settled" : isClosed(bet.closesAt) ? "Awaiting settlement" : "Open",
				createdAt: bet.createdAt ?? bet.closesAt ?? null,
			});
		}

		for (const entry of wagerEntries) {
			const winner = getWinningOption(entry.bet);
			const status = winner
				? winner.id === entry.optionId
					? "Won side"
					: "Lost side"
				: isClosed(entry.bet.closesAt)
					? "Locked"
					: "Open";

			activities.push({
				id: `wager-${entry.wagerId}`,
				type: "wager",
				title: entry.bet.title,
				detail: `Backed ${entry.optionName}`,
				amountLabel: `${entry.amount.toLocaleString()} tokens`,
				status,
				createdAt: entry.createdAt ?? entry.bet.createdAt ?? entry.bet.closesAt ?? null,
			});
		}

		return activities
			.slice()
			.sort((left, right) => {
				const leftTimestamp = parseTimestamp(left.createdAt) ?? 0;
				const rightTimestamp = parseTimestamp(right.createdAt) ?? 0;
				return rightTimestamp - leftTimestamp;
			})
			.slice(0, 10);
	});
	const marketPositions = $derived.by(() => {
		const grouped = new Map<
			string,
			{
				bet: Bet;
				stake: number;
				selections: string[];
			}
		>();

		for (const entry of wagerEntries) {
			const current = grouped.get(entry.bet.id) ?? {
				bet: entry.bet,
				stake: 0,
				selections: [],
			};

			current.stake += entry.amount;
			if (!current.selections.includes(entry.optionName)) {
				current.selections.push(entry.optionName);
			}
			grouped.set(entry.bet.id, current);
		}

		return [...grouped.values()]
			.sort((left, right) => new Date(right.bet.createdAt).getTime() - new Date(left.bet.createdAt).getTime())
			.slice(0, 6);
	});

	onMount(async () => {
		if (!browser) {
			return;
		}

		currentTime = Date.now();
		viewer = getCachedCurrentUser();
		market = getCachedMarketState();
		viewer = await getCurrentUser();
		market = await loadMarketState();
	});

	async function submitAuth() {
		authLoading = true;
		authError = "";

		try {
			viewer =
				authMode === "signin"
					? await signIn({ email: form.email, password: form.password })
					: await signUp({
							displayName: form.displayName,
							email: form.email,
							password: form.password,
						});

			form = {
				displayName: "",
				email: "",
				password: "",
			};

			await goto(redirectTo, { invalidateAll: true });
			window.location.reload();
		} catch (error) {
			authError = error instanceof Error ? error.message : "Could not complete authentication.";
		} finally {
			authLoading = false;
		}
	}

	async function handleSignOut() {
		signOut();
		viewer = null;
		market = createDefaultState();
		await goto("/", { invalidateAll: true });
		window.location.reload();
	}

	function noopWager() {}
	function noopResolve() {}
</script>

<div class="mx-auto flex min-h-[calc(100vh-5rem)] w-full max-w-7xl items-center px-4 py-8 md:px-6 lg:px-8">
	<div class="w-full">
		{#if viewer}
			<div class="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
				<Card.Root class="border-border/70 bg-card/92 shadow-[0_24px_80px_rgba(28,32,51,0.18)] backdrop-blur xl:col-span-2">
					<Card.Content class="grid gap-6 p-6 md:p-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
						<div class="space-y-4">
							<div class="flex flex-wrap items-center gap-2">
								<Badge variant="outline">Player dashboard</Badge>
								<Badge variant="outline">{viewer.email}</Badge>
							</div>
							<div class="space-y-2">
								<h1 class="text-4xl font-black tracking-[-0.06em] md:text-5xl">{viewer.displayName}</h1>
								<p class="max-w-2xl text-sm leading-6 text-muted-foreground md:text-base">
									Your account is live. This view tracks current bankroll, open exposure, recent bets, and the markets you have started.
								</p>
							</div>
							<div class="grid gap-3 text-sm md:grid-cols-2 xl:grid-cols-4">
								<div class="border border-border/70 bg-background/60 p-4">
									<div class="text-[10px] uppercase tracking-[0.24em] text-muted-foreground">Wallet</div>
									<div class="mt-2 text-2xl font-black tracking-[-0.05em]">{viewer.walletBalance.toLocaleString()}</div>
									<p class="mt-1 text-xs text-muted-foreground">Available tokens right now</p>
								</div>
								<div class="border border-border/70 bg-background/60 p-4">
									<div class="text-[10px] uppercase tracking-[0.24em] text-muted-foreground">At risk</div>
									<div class="mt-2 text-2xl font-black tracking-[-0.05em]">{tokensAtRisk.toLocaleString()}</div>
									<p class="mt-1 text-xs text-muted-foreground">Tokens committed in open markets</p>
								</div>
								<div class="border border-border/70 bg-background/60 p-4">
									<div class="text-[10px] uppercase tracking-[0.24em] text-muted-foreground">Pending drip</div>
									<div class="mt-2 text-2xl font-black tracking-[-0.05em]">{pendingDrip.toLocaleString()}</div>
									<p class="mt-1 text-xs text-muted-foreground">Claimable from the daily faucet</p>
								</div>
								<div class="border border-border/70 bg-background/60 p-4">
									<div class="text-[10px] uppercase tracking-[0.24em] text-muted-foreground">Best streak</div>
									<div class="mt-2 text-2xl font-black tracking-[-0.05em]">{viewer.bestClaimStreak}</div>
									<p class="mt-1 text-xs text-muted-foreground">Best daily-claim run to date</p>
								</div>
							</div>
						</div>

						<div class="flex h-full flex-col justify-between gap-5 border border-border/70 bg-background/55 p-5">
							<div class="space-y-5">
								<div>
									<div class="text-[10px] uppercase tracking-[0.28em] text-muted-foreground">Account snapshot</div>
									<p class="mt-3 text-sm leading-6 text-muted-foreground">
										You have joined {joinedBetCount} market{joinedBetCount === 1 ? "" : "s"}, created {createdBets.length} market{createdBets.length === 1 ? "" : "s"}, and logged {wagerEntries.length} wager{wagerEntries.length === 1 ? "" : "s"}.
									</p>
								</div>
								<div class="grid gap-3 text-sm sm:grid-cols-2">
									<div class="border border-border/70 bg-background/60 p-4">
										<div class="text-[10px] uppercase tracking-[0.24em] text-muted-foreground">Open positions</div>
										<div class="mt-2 text-xl font-black tracking-[-0.05em]">{openPositions.length}</div>
									</div>
									<div class="border border-border/70 bg-background/60 p-4">
										<div class="text-[10px] uppercase tracking-[0.24em] text-muted-foreground">Locked positions</div>
										<div class="mt-2 text-xl font-black tracking-[-0.05em]">{closedUnsettledPositions.length}</div>
									</div>
									<div class="border border-border/70 bg-background/60 p-4">
										<div class="text-[10px] uppercase tracking-[0.24em] text-muted-foreground">Settled positions</div>
										<div class="mt-2 text-xl font-black tracking-[-0.05em]">{settledPositions.length}</div>
									</div>
									<div class="border border-border/70 bg-background/60 p-4">
										<div class="text-[10px] uppercase tracking-[0.24em] text-muted-foreground">Lifetime claimed</div>
										<div class="mt-2 text-xl font-black tracking-[-0.05em]">{viewer.totalClaimed.toLocaleString()}</div>
									</div>
								</div>
							</div>
							<div class="flex flex-wrap gap-3">
								<Button href={redirectTo === "/auth" ? "/" : redirectTo}>Back to app</Button>
								<Button href="/create" variant="outline">Create a bet</Button>
								<Button variant="outline" onclick={handleSignOut}>Sign out</Button>
							</div>
						</div>
					</Card.Content>
				</Card.Root>

				<Card.Root class="border-border/60 bg-card/88 shadow-[0_20px_70px_rgba(28,32,51,0.12)] backdrop-blur">
					<Card.Content class="p-6 md:p-7">
						<div class="flex items-center justify-between gap-3">
							<div>
								<Badge variant="outline">Recent activity</Badge>
								<h2 class="mt-3 text-3xl font-black tracking-[-0.05em]">History</h2>
							</div>
						</div>
						<div class="mt-6 space-y-3">
							{#if recentActivity.length > 0}
								{#each recentActivity as item (item.id)}
									<div class="border border-border/70 bg-background/60 p-4">
										<div class="flex flex-wrap items-start justify-between gap-3">
											<div>
												<p class="text-sm font-semibold">{item.title}</p>
												<p class="mt-1 text-sm text-muted-foreground">{item.detail}</p>
											</div>
											<div class="text-right">
												<p class="text-sm font-semibold">{item.amountLabel}</p>
												<p class="mt-1 text-xs uppercase tracking-[0.18em] text-muted-foreground">{item.status}</p>
											</div>
										</div>
										<p class="mt-3 text-xs text-muted-foreground">
											{formatActivityDate(item.createdAt)}
										</p>
									</div>
								{/each}
							{:else}
								<div class="border border-dashed border-border/70 bg-background/45 p-5 text-sm leading-6 text-muted-foreground">
									No history yet. Place a wager or create a market and this feed will start filling in.
								</div>
							{/if}
						</div>
					</Card.Content>
				</Card.Root>

				<Card.Root class="border-border/60 bg-card/92 shadow-[0_24px_80px_rgba(28,32,51,0.18)] backdrop-blur">
					<Card.Content class="p-6 md:p-7">
						<Badge variant="outline">Current book</Badge>
						<h2 class="mt-3 text-3xl font-black tracking-[-0.05em]">Your positions</h2>
						<div class="mt-6 space-y-3">
							{#if marketPositions.length > 0}
								{#each marketPositions as position (position.bet.id)}
									{@const winner = getWinningOption(position.bet)}
									<div class="border border-border/70 bg-background/60 p-4">
										<div class="flex flex-wrap items-start justify-between gap-3">
											<div>
												<p class="text-sm font-semibold">{position.bet.title}</p>
												<p class="mt-1 text-sm text-muted-foreground">{position.selections.join(", ")}</p>
											</div>
											<div class="text-right">
												<p class="text-sm font-semibold">{position.stake.toLocaleString()} staked</p>
												<p class="mt-1 text-xs text-muted-foreground">Pool {getTotalPool(position.bet).toLocaleString()}</p>
											</div>
										</div>
										<div class="mt-3 flex flex-wrap items-center gap-2 text-xs uppercase tracking-[0.16em] text-muted-foreground">
											<span>{position.bet.category}</span>
											<span>•</span>
											<span>
												{winner
													? `Winner: ${winner.name}`
													: isClosed(position.bet.closesAt)
														? "Closed, awaiting settlement"
														: "Still open"}
											</span>
										</div>
									</div>
								{/each}
							{:else}
								<div class="border border-dashed border-border/70 bg-background/45 p-5 text-sm leading-6 text-muted-foreground">
									No positions yet. Back a side on any market and your open exposure will show up here.
								</div>
							{/if}
						</div>
					</Card.Content>
				</Card.Root>
			</div>
		{:else}
			<div class="space-y-6">
				<div class="grid gap-6 xl:grid-cols-[1.05fr_1.2fr]">
					<Card.Root class="border-border/60 bg-card/88 shadow-[0_20px_70px_rgba(28,32,51,0.12)] backdrop-blur">
						<Card.Content class="p-6 md:p-8">
							<div class="space-y-3">
								<Badge variant="outline">Account access</Badge>
								<h1 class="text-4xl leading-none font-black tracking-[-0.06em] md:text-6xl">
									{authMode === "signin" ? "Sign in and claim your drip." : "Create your Betweiss account."}
								</h1>
								<p class="max-w-xl text-sm leading-6 text-muted-foreground">
									Sign in to access your wallet, collect your daily drip, and start placing wagers. Create an account if you are joining the market for the first time.
								</p>
							</div>
						</Card.Content>
					</Card.Root>

					<Card.Root class="border-border/60 bg-card/92 shadow-[0_24px_80px_rgba(28,32,51,0.18)] backdrop-blur">
						<Card.Content class="p-6 md:p-8">
							<div class="space-y-6">
								<div class="space-y-3">
									<Badge variant="outline">{authMode === "signin" ? "Welcome back" : "First time here"}</Badge>
									<h2 class="text-3xl font-black tracking-[-0.05em] md:text-4xl">
										{authMode === "signin" ? "Jump back into the market." : "Set up your player account."}
									</h2>
								</div>

								<div class="flex items-center gap-2 text-sm font-medium">
									<Button
										type="button"
										size="sm"
										variant={authMode === "signin" ? "default" : "outline"}
										onclick={() => {
											authMode = "signin";
											authError = "";
										}}
									>
										Sign in
									</Button>
									<Button
										type="button"
										size="sm"
										variant={authMode === "signup" ? "default" : "outline"}
										onclick={() => {
											authMode = "signup";
											authError = "";
										}}
									>
										Create account
									</Button>
								</div>

								<form
									class="grid gap-4 lg:grid-cols-2"
									onsubmit={(event) => {
										event.preventDefault();
										void submitAuth();
									}}
								>
									{#if authMode === "signup"}
										<div class="lg:col-span-2">
											<Input bind:value={form.displayName} placeholder="Display name" />
										</div>
									{/if}

									<Input bind:value={form.email} type="email" placeholder="you@betweiss.dev" required />
									<Input bind:value={form.password} type="password" placeholder="Password" required />
									<Button type="submit" disabled={authLoading} class="lg:col-span-2">
										{authLoading ? "Working..." : authMode === "signin" ? "Enter Betweiss" : "Join Betweiss"}
									</Button>

									{#if authError}
										<p class="text-sm text-destructive lg:col-span-2">{authError}</p>
									{/if}
								</form>
							</div>
						</Card.Content>
					</Card.Root>
				</div>

			</div>
		{/if}
	</div>
</div>
