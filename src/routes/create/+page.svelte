<svelte:options runes={true} />

<script lang="ts">
	import { goto } from "$app/navigation";
	import { onMount } from "svelte";
	import {
		createBet as createBetMutation,
		getCachedMarketState,
		loadMarketState,
		loadUserDirectory,
	} from "$lib/backend.js";
	import { Badge } from "$lib/components/ui/badge/index.js";
	import { Button } from "$lib/components/ui/button/index.js";
	import { Input } from "$lib/components/ui/input/index.js";
	import { Textarea } from "$lib/components/ui/textarea/index.js";
	import * as Card from "$lib/components/ui/card/index.js";
	import PlusCircle from "phosphor-svelte/lib/PlusCircle";
	import Sparkle from "phosphor-svelte/lib/Sparkle";
	import {
		CREATION_BONUS,
		DEFAULT_CLOSE_TIME,
		ENGAGEMENT_BONUS,
		ENGAGEMENT_WAGER_TARGET,
		MINIMUM_SEED_AMOUNT,
		SETTLEMENT_BONUS,
		type CreateBetInput,
		type MarketState,
		type UserDirectoryEntry,
		addDays,
		formatDateInput
	} from "$lib/market.js";

	let loaded = $state(false);
	let toast = $state("");
	let toastTimer: number | undefined;
	let market: MarketState = $state(getCachedMarketState());
	let form: CreateBetInput = $state(createDefaultForm());
	let userDirectory: UserDirectoryEntry[] = $state([]);
	let exclusionMenuOpen = $state(false);
	let exclusionSearch = $state("");
	let exclusionMenuElement: HTMLDivElement | null = $state(null);
	let exclusionSearchInput: HTMLInputElement | null = $state(null);
	let selectableUsers = $derived(
		userDirectory.filter((user) => user.id !== market.currentUserId)
	);
	let filteredSelectableUsers = $derived.by(() => {
		const query = exclusionSearch.trim().toLowerCase();

		if (!query) {
			return selectableUsers;
		}

		return selectableUsers.filter((user) => user.displayName.toLowerCase().includes(query));
	});
	let selectedExcludedUsers = $derived(
		selectableUsers.filter((user) => form.excludedUserIds.includes(user.id))
	);

	onMount(() => {
		form.closeDate = formatDateInput(addDays(new Date(), 1));
		void refreshMarket();

		return () => {
			exclusionMenuOpen = false;
		};
	});

	function createDefaultForm(): CreateBetInput {
		return {
			title: "",
			category: "",
			description: "",
			optionA: "",
			optionB: "",
			closeDate: formatDateInput(addDays(new Date(), 1)),
			closeTime: "",
			seedAmount: 100,
			excludedUserIds: []
		};
	}

	function toggleExcludedUser(userId: string) {
		const nextExcludedUserIds = form.excludedUserIds.includes(userId)
			? form.excludedUserIds.filter((entry) => entry !== userId)
			: [...form.excludedUserIds, userId];

		form = {
			...form,
			excludedUserIds: nextExcludedUserIds
		};
	}

	function toggleExclusionMenu() {
		exclusionMenuOpen = !exclusionMenuOpen;

		if (!exclusionMenuOpen) {
			exclusionSearch = "";
			return;
		}

		window.setTimeout(() => {
			exclusionSearchInput?.focus();
		}, 0);
	}

	function closeExclusionMenu() {
		exclusionMenuOpen = false;
		exclusionSearch = "";
	}

	function handleWindowClick(event: MouseEvent) {
		if (!exclusionMenuOpen || !exclusionMenuElement) {
			return;
		}

		if (event.target instanceof Node && exclusionMenuElement.contains(event.target)) {
			return;
		}

		closeExclusionMenu();
	}

	function handleWindowKeydown(event: KeyboardEvent) {
		if (event.key === "Escape" && exclusionMenuOpen) {
			closeExclusionMenu();
		}
	}

	function showToast(message: string) {
		toast = message;
		window.clearTimeout(toastTimer);
		toastTimer = window.setTimeout(() => {
			toast = "";
		}, 2400);
	}

	async function createBet() {
		if (!market.isAuthenticated) {
			showToast("Sign in on the auth page before creating a market.");
			return;
		}

		const title = form.title.trim();
		const category = form.category.trim();
		const description = form.description.trim();
		const optionA = form.optionA.trim();
		const optionB = form.optionB.trim();
		const seedAmount = Number(form.seedAmount);

		if (!title || !category || !description || !optionA || !optionB || !form.closeDate) {
			showToast("Fill in all the bet details before launching it.");
			return;
		}

		if (form.closeTime && !/^\d{2}:\d{2}$/.test(form.closeTime)) {
			showToast("Closing time must use the HH:MM format.");
			return;
		}

		if (optionA.toLowerCase() === optionB.toLowerCase()) {
			showToast("Make the two outcomes distinct so the room has a real choice.");
			return;
		}

		if (!Number.isFinite(seedAmount) || seedAmount < 0) {
			showToast("Starter pot must be a valid token number.");
			return;
		}

		if (seedAmount < MINIMUM_SEED_AMOUNT) {
			showToast(`Starter pot must be at least ${MINIMUM_SEED_AMOUNT} tokens.`);
			return;
		}

		if (seedAmount > market.wallet) {
			showToast("That starter pot is bigger than your current token pouch.");
			return;
		}

		try {
			const result = await createBetMutation({
				title,
				category,
				description,
				optionA,
				optionB,
				closeDate: form.closeDate,
				closeTime: form.closeTime,
				seedAmount,
				excludedUserIds: form.excludedUserIds
			});

			form = createDefaultForm();
			await refreshMarket();
			showToast(result.message ?? `Bet launched: "${title}" is live for the office.`);
			await goto("/");
		} catch (error) {
			showToast(error instanceof Error ? error.message : "That market could not be created.");
		}
	}

	async function refreshMarket() {
		try {
			market = await loadMarketState();
			userDirectory = market.isAuthenticated ? await loadUserDirectory() : [];
		} catch (error) {
			showToast(error instanceof Error ? error.message : "Could not load your wallet.");
		} finally {
			loaded = true;
		}
	}
</script>

<svelte:window onclick={handleWindowClick} onkeydown={handleWindowKeydown} />

<svelte:head>
	<title>Betweiss | Create a Bet</title>
	<meta
		name="description"
		content="Create a new office bet with two outcomes, a closing date, and a starter pot."
	/>
</svelte:head>

<div class="min-h-screen bg-[radial-gradient(circle_at_top_left,_rgba(120,196,255,0.18),_transparent_24%),radial-gradient(circle_at_bottom_right,_rgba(252,201,91,0.2),_transparent_28%),linear-gradient(180deg,_var(--background)_0%,_color-mix(in_oklab,var(--background)_82%,white)_100%)]">
	<div class="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 md:px-6 lg:px-8">
		<section class="grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
			<Card.Root class="border-border/60 bg-card/90 shadow-[0_20px_70px_rgba(28,32,51,0.12)] backdrop-blur">
				<Card.Content class="space-y-6 p-6 md:p-8">
					<div class="flex flex-wrap items-center gap-3">
						<Badge class="bg-[color:var(--chart-2)]/14 text-[color:var(--chart-2)] hover:bg-[color:var(--chart-2)]/14">
							Dedicated create page
						</Badge>
						<Badge variant="outline">{market.isAuthenticated ? "Market setup" : "Sign-in required"}</Badge>
					</div>

					<div class="space-y-4">
						<h1 class="text-4xl leading-none font-black tracking-[-0.06em] md:text-5xl">
							Launch the next office prediction frenzy.
						</h1>
						<p class="text-sm leading-6 text-muted-foreground md:text-base">
							Set up a clear question, two outcomes, and a starter pot. Once it is live, it
							appears back on the home page in the hottest bets section.
						</p>
						{#if !market.isAuthenticated && loaded}
							<p class="text-sm leading-6 text-muted-foreground">
								Sign in on the auth page to create persisted markets and deduct seed from your real wallet.
							</p>
						{/if}
					</div>

					<div class="grid gap-4">
						<div class="border border-border bg-background/70 p-4">
							<p class="text-[11px] uppercase tracking-[0.24em] text-muted-foreground">Wallet available</p>
							<p class="mt-2 text-3xl font-black tracking-[-0.05em]">{market.wallet.toLocaleString()}</p>
							<p class="mt-1 text-sm text-muted-foreground">Tokens ready to seed fresh markets.</p>
						</div>

						<div class="rounded-none border border-border bg-secondary/70 p-4 text-sm leading-6 text-muted-foreground">
							The starter pot is split evenly across both outcomes, and your seed opens the market
							without counting as your own bet. You earn {CREATION_BONUS} on launch, {ENGAGEMENT_BONUS}
							after {ENGAGEMENT_WAGER_TARGET} outside wagers, and {SETTLEMENT_BONUS} when you settle.
							If the market earns engagement, your full seed comes back at settlement too. New markets
							must start with at least {MINIMUM_SEED_AMOUNT} tokens.
						</div>

						<div class="rounded-none border border-border bg-background/70 p-4 text-sm leading-6 text-muted-foreground">
							You can also exclude specific teammates from wagering on this market. Excluded people can
							still view the bet, but they cannot back either side.
						</div>
					</div>

					<div class="flex flex-wrap gap-3">
						<Button href="/" variant="outline">Back to home</Button>
						<Button href="/bets" variant="outline">View all bets</Button>
					</div>
				</Card.Content>
			</Card.Root>

			<Card.Root class="border-border/60 bg-card/92 shadow-[0_22px_70px_rgba(28,32,51,0.14)] backdrop-blur">
				<Card.Header class="space-y-3">
					<div class="flex items-center justify-between gap-3">
						<Badge variant="outline">Create a bet</Badge>
						<PlusCircle size={18} />
					</div>
					<Card.Title class="text-3xl leading-none font-black tracking-[-0.06em]">
						Build a market with clear sides
					</Card.Title>
					<Card.Description class="text-sm leading-6">
						Write the question so teammates instantly understand what they are backing.
					</Card.Description>
				</Card.Header>

				<Card.Content>
					<form
						class="grid gap-4"
						onsubmit={(event) => {
							event.preventDefault();
							void createBet();
						}}
					>
						<fieldset class="grid gap-4" disabled={!market.isAuthenticated}>
							<div class="grid gap-2">
								<label class="text-[11px] uppercase tracking-[0.22em] text-muted-foreground" for="title">
									Bet title
								</label>
								<Input
									id="title"
									bind:value={form.title}
									placeholder="Will the launch demo end with applause?"
								/>
							</div>

							<div class="grid gap-2">
								<label class="text-[11px] uppercase tracking-[0.22em] text-muted-foreground" for="category">
									Category
								</label>
								<Input id="category" bind:value={form.category} placeholder="Launch, Office, Product..." />
							</div>

							<div class="grid gap-2">
								<label class="text-[11px] uppercase tracking-[0.22em] text-muted-foreground" for="description">
									Short description
								</label>
								<Textarea
									id="description"
									bind:value={form.description}
									placeholder="Keep it fun, clear, and very office-safe."
									class="min-h-24"
								/>
							</div>

							<div class="grid gap-4 md:grid-cols-2">
								<div class="grid gap-2">
									<label class="text-[11px] uppercase tracking-[0.22em] text-muted-foreground" for="optionA">
										Option A
									</label>
									<Input id="optionA" bind:value={form.optionA} placeholder="Absolutely" />
								</div>
								<div class="grid gap-2">
									<label class="text-[11px] uppercase tracking-[0.22em] text-muted-foreground" for="optionB">
										Option B
									</label>
									<Input id="optionB" bind:value={form.optionB} placeholder="No chance" />
								</div>
							</div>

							<div class="grid gap-4 md:grid-cols-2">
								<div class="grid gap-2">
									<label class="text-[11px] uppercase tracking-[0.22em] text-muted-foreground" for="closeDate">
										Closing date
									</label>
									<Input id="closeDate" type="date" bind:value={form.closeDate} />
								</div>
								<div class="grid gap-2">
									<label class="text-[11px] uppercase tracking-[0.22em] text-muted-foreground" for="closeTime">
										Closing time
									</label>
									<Input id="closeTime" type="time" bind:value={form.closeTime} />
								</div>
							</div>
							<p class="text-xs text-muted-foreground">
								Closing time is optional. Leave it blank to close at {DEFAULT_CLOSE_TIME}.
							</p>

							<div class="grid gap-4">
								<div class="grid gap-2">
									<label class="text-[11px] uppercase tracking-[0.22em] text-muted-foreground" for="seedAmount">
										Starter pot
									</label>
									<Input
										id="seedAmount"
										type="number"
										min={MINIMUM_SEED_AMOUNT}
										step="10"
										bind:value={form.seedAmount}
									/>
								</div>
							</div>

							<div class="grid gap-3">
								<div class="flex items-center justify-between gap-3">
									<p class="text-[11px] uppercase tracking-[0.22em] text-muted-foreground">
										Exclude people
									</p>
									<p class="text-xs text-muted-foreground">
										{form.excludedUserIds.length} selected
									</p>
								</div>
								<div class="grid gap-3" bind:this={exclusionMenuElement}>
									<Button
										type="button"
										variant="outline"
										class="h-auto min-h-11 w-full items-start justify-between gap-3 px-3 py-3 text-left"
										onclick={toggleExclusionMenu}
									>
										<span class="truncate text-sm">
											{selectedExcludedUsers.length > 0
												? selectedExcludedUsers.map((user) => user.displayName).join(", ")
												: "Select teammates to exclude"}
										</span>
										<span class="text-xs text-muted-foreground">
											{exclusionMenuOpen ? "Close" : "Open"}
										</span>
									</Button>

									{#if exclusionMenuOpen}
										<div class="grid gap-3 border border-border bg-background/95 p-3 shadow-lg backdrop-blur">
											{#if selectableUsers.length > 0}
												<Input
													bind:ref={exclusionSearchInput}
													bind:value={exclusionSearch}
													placeholder="Search teammates"
												/>

												<div class="max-h-56 overflow-y-auto border border-border bg-background/70">
													{#if filteredSelectableUsers.length > 0}
														{#each filteredSelectableUsers as user (user.id)}
															<button
																type="button"
																class={`flex w-full items-center justify-between gap-3 border-b border-border px-3 py-2 text-left text-sm last:border-b-0 ${form.excludedUserIds.includes(user.id) ? "bg-secondary/80" : "bg-transparent hover:bg-secondary/50"}`}
																onclick={() => {
																	toggleExcludedUser(user.id);
																}}
															>
																<span>{user.displayName}</span>
																<span class="text-xs text-muted-foreground">
																	{form.excludedUserIds.includes(user.id) ? "Selected" : "Add"}
																</span>
															</button>
														{/each}
													{:else}
														<p class="px-3 py-4 text-sm text-muted-foreground">
															No teammates match that search.
														</p>
													{/if}
												</div>
											{:else}
												<p class="text-sm text-muted-foreground">
													No other signed-in players found yet.
												</p>
											{/if}
										</div>
									{/if}

									{#if selectedExcludedUsers.length > 0}
										<div class="flex flex-wrap gap-2">
											{#each selectedExcludedUsers as user (user.id)}
												<Badge variant="secondary">{user.displayName}</Badge>
											{/each}
										</div>
									{/if}
								</div>
							</div>

							<Button
								type="submit"
								disabled={!market.isAuthenticated}
								class="w-full bg-[color:var(--chart-2)] text-white hover:bg-[color:var(--chart-2)]/90"
							>
								{market.isAuthenticated ? "Create bet and seed it" : "Sign in on the auth page to create a bet"}
							</Button>
						</fieldset>
					</form>
				</Card.Content>
			</Card.Root>
		</section>
	</div>
</div>

{#if toast}
	<div class="fixed right-4 bottom-4 z-50 border border-border bg-card px-4 py-3 text-sm shadow-2xl md:right-6 md:bottom-6">
		{toast}
	</div>
{/if}
