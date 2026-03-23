<script lang="ts">
	import { browser } from '$app/environment';
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import './layout.css';
	import favicon from '$lib/assets/favicon.svg';
	import { Button } from '$lib/components/ui/button/index.js';
	import { getCachedCurrentUser, getCurrentUser } from '$lib/backend.js';
	import { pb } from '$lib/pocketbase.js';

	let { children } = $props();
	let viewer = $state<Awaited<ReturnType<typeof getCurrentUser>>>(null);

	onMount(() => {
		if (!browser) {
			return;
		}

		viewer = getCachedCurrentUser();
		const removeAuthListener = pb.authStore.onChange(() => {
			viewer = getCachedCurrentUser();
		});

		void (async () => {
			viewer = await getCurrentUser();
		})();

		return () => {
			removeAuthListener();
		};
	});
</script>

<svelte:head><link rel="icon" href={favicon} /></svelte:head>

<div class="min-h-screen">
	<header class="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur">
		<div class="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3 md:px-6 lg:px-8">
			<a href="/" class="text-sm font-black tracking-[0.32em] uppercase">Betweiss</a>
			<nav class="ml-auto flex flex-wrap items-center justify-end gap-2">
				<Button href="/" variant={page.url.pathname === '/' ? 'default' : 'outline'} size="sm">
					Home
				</Button>
				{#if viewer}
					<Button href="/create" variant={page.url.pathname === '/create' ? 'default' : 'outline'} size="sm">
						Create
					</Button>
					<Button href="/my-bets" variant={page.url.pathname === '/my-bets' ? 'default' : 'outline'} size="sm">
						My bets
					</Button>
					<Button
						href="/leaderboard"
						variant={page.url.pathname === '/leaderboard' ? 'default' : 'outline'}
						size="sm"
					>
						Leaderboard
					</Button>
				{/if}
				<Button href="/bets" variant={page.url.pathname === '/bets' ? 'default' : 'outline'} size="sm">
					All bets
				</Button>
				<Button href="/auth" variant={page.url.pathname === '/auth' ? 'default' : 'outline'} size="sm">
					{viewer ? 'User' : 'Sign in / Register'}
				</Button>
			</nav>
		</div>
	</header>

	{@render children()}
</div>
