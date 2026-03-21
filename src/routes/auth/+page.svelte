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
	import { getCachedCurrentUser, getCurrentUser, signIn, signOut, signUp } from "$lib/backend.js";

	let authMode = $state<"signin" | "signup">("signin");
	let authLoading = $state(false);
	let authError = $state("");
	let viewer = $state(getCachedCurrentUser());
	let form = $state({
		displayName: "",
		email: "",
		password: "",
	});

	const redirectTo = $derived(page.url.searchParams.get("redirectTo") || "/");

	onMount(async () => {
		if (!browser) {
			return;
		}

		viewer = getCachedCurrentUser();
		viewer = await getCurrentUser();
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
		await goto("/", { invalidateAll: true });
		window.location.reload();
	}
</script>

<div class="mx-auto flex min-h-[calc(100vh-5rem)] w-full max-w-7xl items-center px-4 py-8 md:px-6 lg:px-8">
	<div class="w-full">
		{#if viewer}
			<Card.Root class="mx-auto max-w-5xl border-border/70 bg-card/92 shadow-[0_24px_80px_rgba(28,32,51,0.18)] backdrop-blur">
				<Card.Content class="grid gap-8 p-6 md:p-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
					<div class="space-y-4">
						<Badge variant="outline">Signed in</Badge>
						<div class="space-y-2">
							<h1 class="text-4xl font-black tracking-[-0.06em] md:text-5xl">{viewer.displayName}</h1>
							<p class="max-w-2xl text-sm leading-6 text-muted-foreground md:text-base">
								Your wallet and streak are live. Jump back into the market, open a new bet, or sign out here.
							</p>
						</div>

						<div class="grid gap-3 text-sm md:grid-cols-3">
							<div class="border border-border/70 bg-background/60 p-4">
								<div class="text-[10px] uppercase tracking-[0.24em] text-muted-foreground">Wallet</div>
								<div class="mt-2 text-2xl font-black tracking-[-0.05em]">
									{viewer.walletBalance.toLocaleString()}
								</div>
							</div>
							<div class="border border-border/70 bg-background/60 p-4">
								<div class="text-[10px] uppercase tracking-[0.24em] text-muted-foreground">Streak</div>
								<div class="mt-2 text-2xl font-black tracking-[-0.05em]">{viewer.claimStreak}</div>
							</div>
							<div class="border border-border/70 bg-background/60 p-4">
								<div class="text-[10px] uppercase tracking-[0.24em] text-muted-foreground">Claimed</div>
								<div class="mt-2 text-2xl font-black tracking-[-0.05em]">
									{viewer.totalClaimed.toLocaleString()}
								</div>
							</div>
						</div>
					</div>

					<div class="flex flex-col justify-between gap-5 border border-border/70 bg-background/55 p-5">
						<div class="space-y-3">
							<div class="text-[10px] uppercase tracking-[0.28em] text-muted-foreground">Control room</div>
							<p class="text-sm leading-6 text-muted-foreground">
								Keep moving through the app from here. Your auth session is active and your user data is synced.
							</p>
						</div>
						<div class="flex flex-wrap gap-3">
							<Button href={redirectTo === "/auth" ? "/" : redirectTo}>Back to app</Button>
							<Button href="/create" variant="outline">Create a bet</Button>
							<Button variant="outline" onclick={handleSignOut}>Sign out</Button>
						</div>
					</div>
				</Card.Content>
			</Card.Root>
		{:else}
			<div class="grid gap-6 xl:grid-cols-[1.05fr_1.2fr]">
				<Card.Root class="border-border/60 bg-card/88 shadow-[0_20px_70px_rgba(28,32,51,0.12)] backdrop-blur">
					<Card.Content class="p-6 md:p-8">
						<div class="space-y-3">
							<Badge variant="outline">Account access</Badge>
							<h1 class="text-4xl leading-none font-black tracking-[-0.06em] md:text-6xl">
								{authMode === "signin" ? "Sign in and claim your drip." : "Create your Betweiss account."}
							</h1>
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
		{/if}
	</div>
</div>
