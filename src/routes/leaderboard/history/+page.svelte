<svelte:options runes={true} />

<script lang="ts">
	import { onMount } from "svelte";
	import { Badge } from "$lib/components/ui/badge/index.js";
	import { Button } from "$lib/components/ui/button/index.js";
	import * as Card from "$lib/components/ui/card/index.js";
	import { getCachedCurrentUser, loadLeaderboardMonths, loadMonthlyLeaderboard } from "$lib/backend.js";
	import { pb } from "$lib/pocketbase.js";
	import type { LeaderboardMonthOption, MonthlyLeaderboard } from "$lib/market.js";
	import ClockCounterClockwise from "phosphor-svelte/lib/ClockCounterClockwise";
	import Trophy from "phosphor-svelte/lib/Trophy";

	let viewer = $state(getCachedCurrentUser());
	let loaded = $state(false);
	let leaderboardLoaded = $state(false);
	let errorMessage = $state("");
	let months = $state<LeaderboardMonthOption[]>([]);
	let selectedMonth = $state("");
	let leaderboard = $state<MonthlyLeaderboard | null>(null);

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

	onMount(() => {
		const removeAuthListener = pb.authStore.onChange(() => {
			viewer = getCachedCurrentUser();

			if (!viewer) {
				months = [];
				selectedMonth = "";
				leaderboard = null;
				loaded = true;
				leaderboardLoaded = true;
				errorMessage = "";
				return;
			}

			void refreshHistory();
		});

		void refreshHistory();

		return () => {
			removeAuthListener();
		};
	});

	async function refreshHistory() {
		viewer = getCachedCurrentUser();

		if (!viewer) {
			loaded = true;
			leaderboardLoaded = true;
			months = [];
			selectedMonth = "";
			leaderboard = null;
			errorMessage = "";
			return;
		}

		loaded = false;
		leaderboardLoaded = false;
		errorMessage = "";

		try {
			months = await loadLeaderboardMonths();
			selectedMonth = months[0]?.value ?? "";

			if (selectedMonth) {
				leaderboard = await loadMonthlyLeaderboard(selectedMonth);
			} else {
				leaderboard = null;
			}
		} catch (error) {
			errorMessage = error instanceof Error ? error.message : "Could not load leaderboard history.";
		} finally {
			loaded = true;
			leaderboardLoaded = true;
		}
	}

	async function selectMonth(month: string) {
		if (month === selectedMonth) {
			return;
		}

		selectedMonth = month;
		leaderboardLoaded = false;
		errorMessage = "";

		try {
			leaderboard = await loadMonthlyLeaderboard(month);
		} catch (error) {
			errorMessage = error instanceof Error ? error.message : "Could not load that month.";
		} finally {
			leaderboardLoaded = true;
		}
	}

	function getRankLabel(index: number) {
		return `#${index + 1}`;
	}
</script>

<svelte:head>
	<title>Betweiss | Leaderboard History</title>
	<meta
		name="description"
		content="Browse older Betweiss monthly standings without crowding the live leaderboard."
	/>
</svelte:head>

<div class="min-h-screen bg-[radial-gradient(circle_at_top_left,_rgba(253,224,71,0.2),_transparent_24%),radial-gradient(circle_at_top_right,_rgba(56,189,248,0.16),_transparent_24%),linear-gradient(180deg,_var(--background)_0%,_color-mix(in_oklab,var(--background)_86%,white)_100%)]">
	<div class="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 md:px-6 lg:px-8">
		<section class="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
			<Card.Root class="border-border/60 bg-card/90 shadow-[0_20px_70px_rgba(28,32,51,0.12)] backdrop-blur">
				<Card.Content class="space-y-6 p-6 md:p-8">
					<div class="flex flex-wrap items-center gap-3">
						<Badge class="bg-[color:var(--chart-4)]/15 text-[color:var(--chart-4)] hover:bg-[color:var(--chart-4)]/15">
							History vault
						</Badge>
						<Badge variant="outline">{viewer ? "Past months only" : "Sign-in required"}</Badge>
					</div>

					<div class="space-y-4">
						<h1 class="max-w-4xl text-4xl leading-none font-black tracking-[-0.06em] md:text-6xl">
							Check your history.
						</h1>
						<p class="max-w-2xl text-sm leading-6 text-muted-foreground md:text-base">
							Open previous leaderboard months to see how each cycle ended and where everyone finished.
						</p>
						<div class="flex flex-wrap gap-3">
							<Button href="/leaderboard" variant="outline" size="sm">Back to current leaderboard</Button>
						</div>
					</div>
				</Card.Content>
			</Card.Root>

			<Card.Root class="border-border/60 bg-card/88">
				<Card.Content class="space-y-4 p-6">
					<div class="flex items-start justify-between gap-4">
						<div class="space-y-2">
							<p class="text-[11px] uppercase tracking-[0.24em] text-muted-foreground">Available months</p>
							<p class="text-3xl font-black tracking-[-0.05em]">{months.length}</p>
						</div>
						<ClockCounterClockwise size={20} />
					</div>
					<p class="text-sm leading-6 text-muted-foreground">
						Choose any finished month to inspect who led the board when that cycle ended.
					</p>
				</Card.Content>
			</Card.Root>
		</section>

		{#if !viewer}
			<Card.Root class="border-border/60 bg-card/88">
				<Card.Content class="space-y-4 p-6">
					<h2 class="text-2xl font-black tracking-[-0.04em]">History locked</h2>
					<p class="text-sm leading-6 text-muted-foreground">
						Sign in to open the archive of past leaderboard months.
					</p>
					<div>
						<Button href="/auth?redirectTo=/leaderboard/history">Sign in to view history</Button>
					</div>
				</Card.Content>
			</Card.Root>
		{:else if !loaded}
			<Card.Root class="border-border/60 bg-card/88">
				<Card.Content class="p-6 text-sm leading-6 text-muted-foreground">
					Loading past leaderboard months...
				</Card.Content>
			</Card.Root>
		{:else if errorMessage}
			<Card.Root class="border-destructive/40 bg-card/88">
				<Card.Content class="space-y-4 p-6">
					<h2 class="text-2xl font-black tracking-[-0.04em]">Could not load history</h2>
					<p class="text-sm leading-6 text-muted-foreground">{errorMessage}</p>
					<div>
						<Button onclick={refreshHistory}>Try again</Button>
					</div>
				</Card.Content>
			</Card.Root>
		{:else if months.length === 0}
			<Card.Root class="border-border/60 bg-card/88">
				<Card.Content class="space-y-4 p-6">
					<h2 class="text-2xl font-black tracking-[-0.04em]">No past months yet</h2>
					<p class="text-sm leading-6 text-muted-foreground">
						Once a month closes, it will appear here as a historical standings snapshot you can reopen anytime.
					</p>
				</Card.Content>
			</Card.Root>
		{:else}
			<section class="grid gap-6 xl:grid-cols-[0.38fr_0.62fr]">
				<Card.Root class="border-border/60 bg-card/90">
					<Card.Content class="space-y-4 p-6">
						<div class="space-y-2">
							<p class="text-[11px] uppercase tracking-[0.24em] text-muted-foreground">Month picker</p>
							<h2 class="text-2xl font-black tracking-[-0.04em]">Finished cycles</h2>
						</div>

						<div class="grid gap-2">
							{#each months as month (month.value)}
								<Button
									variant={month.value === selectedMonth ? "default" : "outline"}
									onclick={() => void selectMonth(month.value)}
									class="justify-start"
								>
									{month.label}
								</Button>
							{/each}
						</div>
					</Card.Content>
				</Card.Root>

				<Card.Root class="border-border/60 bg-card/90">
					<Card.Content class="space-y-5 p-0">
						<div class="flex items-center justify-between gap-4 px-6 pt-6">
							<div class="space-y-2">
								<p class="text-[11px] uppercase tracking-[0.24em] text-muted-foreground">Archived standings</p>
								<h2 class="text-2xl font-black tracking-[-0.04em]">{monthLabel || "Select a month"}</h2>
							</div>
							<Trophy size={20} />
						</div>

						{#if !leaderboardLoaded}
							<div class="px-6 pb-6 text-sm leading-6 text-muted-foreground">
								Loading {selectedMonth} standings...
							</div>
						{:else if leaderboard}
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
											<tr>
												<td class="px-6 py-4 font-semibold">{getRankLabel(index)}</td>
												<td class="px-4 py-4">{entry.displayName}</td>
												<td class="px-4 py-4 text-right font-bold">{entry.totalEarned.toLocaleString()}</td>
												<td class="px-4 py-4 text-right">{entry.dailyClaims.toLocaleString()}</td>
												<td class="px-4 py-4 text-right">{entry.rewardsAndRefunds.toLocaleString()}</td>
												<td class="px-6 py-4 text-right">{entry.winnings.toLocaleString()}</td>
											</tr>
										{/each}
									</tbody>
								</table>
							</div>
						{/if}
					</Card.Content>
				</Card.Root>
			</section>
		{/if}
	</div>
</div>
