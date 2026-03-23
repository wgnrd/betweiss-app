<svelte:options runes={true} />

<script lang="ts">
	import { onMount } from "svelte";
	import { Button } from "$lib/components/ui/button/index.js";
	import { Badge } from "$lib/components/ui/badge/index.js";
	import * as Card from "$lib/components/ui/card/index.js";
	import { getCachedCurrentUser, loadMonthlyLeaderboard } from "$lib/backend.js";
	import { pb } from "$lib/pocketbase.js";
	import type { MonthlyLeaderboard } from "$lib/market.js";
	import Coins from "phosphor-svelte/lib/Coins";
	import Sparkle from "phosphor-svelte/lib/Sparkle";
	import Trophy from "phosphor-svelte/lib/Trophy";

	let viewer = $state(getCachedCurrentUser());
	let loaded = $state(false);
	let errorMessage = $state("");
	let leaderboard = $state<MonthlyLeaderboard | null>(null);
	let now = $state(Date.now());
	let countdownInterval: number | undefined;

	const monthLabel = $derived.by(() => {
		if (!leaderboard) {
			return "";
		}

		return new Intl.DateTimeFormat(undefined, {
			month: "long",
			year: "numeric",
			timeZone: "UTC",
		}).format(new Date(leaderboard.monthStart));
	});
	let entries = $derived(leaderboard?.entries ?? []);
	let topThree = $derived(entries.slice(0, 3));
	let timeRemainingLabel = $derived.by(() => {
		if (!leaderboard) {
			return "";
		}

		const remainingMs = new Date(leaderboard.monthEnd).getTime() - now;
		if (remainingMs <= 0) {
			return "Reset imminent";
		}

		const totalMinutes = Math.floor(remainingMs / 60_000);
		const days = Math.floor(totalMinutes / 1_440);
		const hours = Math.floor((totalMinutes % 1_440) / 60);
		const minutes = totalMinutes % 60;

		if (days > 0) {
			return `${days}d ${hours}h ${minutes}m left`;
		}

		if (hours > 0) {
			return `${hours}h ${minutes}m left`;
		}

		return `${minutes}m left`;
	});
	let currentViewerRank = $derived.by(() => {
		const viewerId = viewer?.id;

		if (!viewerId) {
			return -1;
		}

		return entries.findIndex((entry) => entry.userId === viewerId) + 1;
	});
	let currentViewerEntry = $derived.by(() => {
		const viewerId = viewer?.id;

		if (!viewerId) {
			return null;
		}

		return entries.find((entry) => entry.userId === viewerId) ?? null;
	});

	onMount(() => {
		countdownInterval = window.setInterval(() => {
			now = Date.now();
		}, 1_000);

		const removeAuthListener = pb.authStore.onChange(() => {
			viewer = getCachedCurrentUser();

			if (!viewer) {
				leaderboard = null;
				loaded = true;
				errorMessage = "";
				return;
			}

			void refreshLeaderboard();
		});

		void refreshLeaderboard();

		return () => {
			window.clearInterval(countdownInterval);
			removeAuthListener();
		};
	});

	async function refreshLeaderboard() {
		viewer = getCachedCurrentUser();

		if (!viewer) {
			loaded = true;
			leaderboard = null;
			errorMessage = "";
			return;
		}

		loaded = false;
		errorMessage = "";

		try {
			leaderboard = await loadMonthlyLeaderboard();
		} catch (error) {
			errorMessage =
				error instanceof Error ? error.message : "Could not load the monthly leaderboard.";
		} finally {
			loaded = true;
		}
	}

	function getRankLabel(index: number) {
		return `#${index + 1}`;
	}
</script>

<svelte:head>
	<title>Betweiss | Leaderboard</title>
	<meta
		name="description"
		content="See who earned the most Betweiss tokens this month across claims, creator rewards, refunds, and winnings."
	/>
</svelte:head>

<div class="min-h-screen bg-[radial-gradient(circle_at_top_left,_rgba(253,224,71,0.2),_transparent_24%),radial-gradient(circle_at_top_right,_rgba(56,189,248,0.16),_transparent_24%),linear-gradient(180deg,_var(--background)_0%,_color-mix(in_oklab,var(--background)_86%,white)_100%)]">
	<div class="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 md:px-6 lg:px-8">
		<section class="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
			<Card.Root class="border-border/60 bg-card/90 shadow-[0_20px_70px_rgba(28,32,51,0.12)] backdrop-blur">
				<Card.Content class="space-y-6 p-6 md:p-8">
					<div class="flex flex-wrap items-center gap-3">
						<Badge class="bg-[color:var(--chart-4)]/15 text-[color:var(--chart-4)] hover:bg-[color:var(--chart-4)]/15">
							Monthly race
						</Badge>
						<Badge variant="outline">
							{monthLabel ? `${monthLabel} standings` : viewer ? "Current month standings" : "Sign-in required"}
						</Badge>
					</div>

					<div class="space-y-4">
						<h1 class="max-w-4xl text-4xl leading-none font-black tracking-[-0.06em] md:text-6xl">
							Who earns the most tokens in {monthLabel || "the current month"}?
						</h1>
						<p class="max-w-2xl text-sm leading-6 text-muted-foreground md:text-base">
							The board counts daily drips, resolved-market winnings, and creator rewards plus refunds.
						</p>
						{#if viewer && timeRemainingLabel}
							<p class="max-w-2xl text-sm leading-6 text-muted-foreground">
								This monthly board resets when the clock runs out: {timeRemainingLabel}.
							</p>
						{/if}
						{#if viewer}
							<div>
								<Button href="/leaderboard/history" variant="outline" size="sm">Past monthly standings</Button>
							</div>
						{/if}
						{#if !viewer}
							<p class="max-w-2xl text-sm leading-6 text-muted-foreground">
								Sign in to unlock the leaderboard and compare your month against the rest of the room.
							</p>
						{/if}
					</div>
				</Card.Content>
			</Card.Root>

			<div class="grid gap-4 sm:grid-cols-3 xl:grid-cols-1">
				<Card.Root class="border-border/60 bg-card/88">
					<Card.Content class="flex items-start justify-between p-5">
						<div class="space-y-2">
							<p class="text-[11px] uppercase tracking-[0.24em] text-muted-foreground">Top earner</p>
							<p class="text-3xl font-black tracking-[-0.05em]">{entries[0]?.totalEarned.toLocaleString() ?? "0"}</p>
						</div>
						<Trophy size={20} />
					</Card.Content>
				</Card.Root>
				<Card.Root class="border-border/60 bg-card/88">
					<Card.Content class="flex items-start justify-between p-5">
						<div class="space-y-2">
							<p class="text-[11px] uppercase tracking-[0.24em] text-muted-foreground">Players ranked</p>
							<p class="text-3xl font-black tracking-[-0.05em]">{entries.length}</p>
						</div>
						<Coins size={20} />
					</Card.Content>
				</Card.Root>
				<Card.Root class="border-border/60 bg-card/88">
					<Card.Content class="flex items-start justify-between p-5">
						<div class="space-y-2">
							<p class="text-[11px] uppercase tracking-[0.24em] text-muted-foreground">Your rank</p>
							<p class="text-3xl font-black tracking-[-0.05em]">{currentViewerRank > 0 ? `#${currentViewerRank}` : "-"}</p>
						</div>
						<Sparkle size={20} />
					</Card.Content>
				</Card.Root>
			</div>
		</section>

		{#if !viewer}
			<Card.Root class="border-border/60 bg-card/88">
				<Card.Content class="space-y-4 p-6">
					<h2 class="text-2xl font-black tracking-[-0.04em]">Leaderboard locked</h2>
					<p class="max-w-2xl text-sm leading-6 text-muted-foreground">
						This tab is only visible in the navbar for signed-in players, and the page itself also
						requires a live session before it loads any ranking data.
					</p>
					<div>
						<Button href="/auth?redirectTo=/leaderboard">Sign in to view the leaderboard</Button>
					</div>
				</Card.Content>
			</Card.Root>
		{:else if !loaded}
			<Card.Root class="border-border/60 bg-card/88">
				<Card.Content class="p-6 text-sm leading-6 text-muted-foreground">
					Building the {monthLabel || "current"} leaderboard...
				</Card.Content>
			</Card.Root>
		{:else if errorMessage}
			<Card.Root class="border-destructive/40 bg-card/88">
				<Card.Content class="space-y-4 p-6">
					<h2 class="text-2xl font-black tracking-[-0.04em]">Could not load the board</h2>
					<p class="text-sm leading-6 text-muted-foreground">{errorMessage}</p>
					<div>
						<Button onclick={refreshLeaderboard}>Try again</Button>
					</div>
				</Card.Content>
			</Card.Root>
		{:else}
			<section class="grid gap-6 xl:grid-cols-[0.9fr_1.1fr]">
				<Card.Root class="border-border/60 bg-card/90">
					<Card.Content class="space-y-5 p-6">
						<div class="space-y-2">
							<p class="text-[11px] uppercase tracking-[0.24em] text-muted-foreground">Podium</p>
							<h2 class="text-2xl font-black tracking-[-0.04em]">Top 3 in {monthLabel}</h2>
						</div>

						<div class="space-y-3">
							{#each topThree as entry, index (entry.userId)}
								<div class="flex items-center justify-between gap-4 border border-border/70 bg-background/70 px-4 py-3">
									<div class="space-y-1">
										<p class="text-[11px] uppercase tracking-[0.24em] text-muted-foreground">{getRankLabel(index)}</p>
										<p class="text-lg font-bold">{entry.displayName}</p>
									</div>
									<p class="text-right text-2xl font-black tracking-[-0.05em]">
										{entry.totalEarned.toLocaleString()}
									</p>
								</div>
							{/each}
						</div>

						{#if currentViewerEntry}
							<div class="border border-dashed border-[color:var(--chart-4)]/45 bg-[color:var(--chart-4)]/8 p-4 text-sm leading-6">
								You are currently <span class="font-semibold">#{currentViewerRank}</span> with
								<span class="font-semibold"> {currentViewerEntry.totalEarned.toLocaleString()} </span>
								tokens earned this month.
							</div>
						{/if}
					</Card.Content>
				</Card.Root>

				<Card.Root class="border-border/60 bg-card/90">
					<Card.Content class="space-y-5 p-0">
						<div class="flex items-center justify-between gap-4 px-6 pt-6">
							<div class="space-y-2">
								<p class="text-[11px] uppercase tracking-[0.24em] text-muted-foreground">Full standings</p>
								<h2 class="text-2xl font-black tracking-[-0.04em]">Monthly token earnings</h2>
							</div>
						</div>

						<div class="overflow-x-auto">
							<table class="min-w-full text-sm">
								<thead class="text-left text-[11px] uppercase tracking-[0.24em] text-muted-foreground">
									<tr class="border-b border-border/70">
										<th class="px-6 py-3 font-medium">Rank</th>
										<th class="px-4 py-3 font-medium">Player</th>
										<th class="px-4 py-3 text-right font-medium">Total</th>
										<th class="px-4 py-3 text-right font-medium">Daily</th>
										<th class="px-4 py-3 text-right font-medium">Rewards</th>
										<th class="px-6 py-3 text-right font-medium">Winnings</th>
									</tr>
								</thead>
								<tbody>
									{#each entries as entry, index (entry.userId)}
										<tr class={entry.userId === viewer?.id ? "bg-[color:var(--chart-4)]/8" : ""}>
											<td class="px-6 py-4 font-semibold">{getRankLabel(index)}</td>
											<td class="px-4 py-4">
												<div class="flex items-center gap-2">
													<span>{entry.displayName}</span>
													{#if entry.userId === viewer?.id}
														<Badge variant="outline">You</Badge>
													{/if}
												</div>
											</td>
											<td class="px-4 py-4 text-right font-bold">{entry.totalEarned.toLocaleString()}</td>
											<td class="px-4 py-4 text-right">{entry.dailyClaims.toLocaleString()}</td>
											<td class="px-4 py-4 text-right">{entry.rewardsAndRefunds.toLocaleString()}</td>
											<td class="px-6 py-4 text-right">{entry.winnings.toLocaleString()}</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
					</Card.Content>
				</Card.Root>
			</section>
		{/if}
	</div>
</div>
