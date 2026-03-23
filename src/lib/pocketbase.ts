import { browser } from "$app/environment";
import PocketBase, { ClientResponseError } from "pocketbase";

const localPocketBaseUrl = "http://127.0.0.1:8090";

function getDefaultBaseUrl() {
	if (!browser) {
		return localPocketBaseUrl;
	}

	const { hostname, origin, port, protocol } = window.location;
	const isLocalhost = hostname === "localhost" || hostname === "127.0.0.1";
	const isDefaultHttpPort = (protocol === "http:" && (port === "" || port === "80")) || (protocol === "https:" && (port === "" || port === "443"));

	if (isLocalhost && !isDefaultHttpPort) {
		return localPocketBaseUrl;
	}

	return origin;
}

const baseUrl = import.meta.env.PUBLIC_POCKETBASE_URL || getDefaultBaseUrl();

export const pb = new PocketBase(baseUrl);

pb.autoCancellation(false);

export type PocketBaseUserRecord = {
	id: string;
	email: string;
	display_name?: string;
	wallet_balance?: number;
	total_claimed?: number;
	total_burned?: number;
	last_claim_day?: string;
	claim_streak?: number;
	best_claim_streak?: number;
};

export function getPocketBaseUrl() {
	return baseUrl;
}

export function mapPocketBaseError(error: unknown) {
	if (error instanceof ClientResponseError) {
		const firstMessage = Object.values(error.response?.data ?? {}).find((value) => {
			return value && typeof value === "object" && "message" in value;
		}) as { message?: string } | undefined;

		return firstMessage?.message ?? error.response?.message ?? error.message;
	}

	if (error instanceof TypeError && error.message.toLowerCase().includes("fetch")) {
		return `PocketBase is unreachable at ${baseUrl}. Start the server or point PUBLIC_POCKETBASE_URL at the correct backend.`;
	}

	if (error instanceof Error) {
		return error.message;
	}

	return "Something went sideways while talking to PocketBase.";
}

export function getDisplayName(record: PocketBaseUserRecord | null | undefined) {
	if (!record) {
		return "";
	}

	return record.display_name?.trim() || record.email?.split("@")[0] || "Player";
}

export async function refreshAuthRecord() {
	if (!browser || !pb.authStore.isValid) {
		return null;
	}

	try {
		await pb.collection("users").authRefresh();
		return pb.authStore.record as unknown as PocketBaseUserRecord;
	} catch (error) {
		if (error instanceof ClientResponseError && (error.status === 401 || error.status === 403)) {
			pb.authStore.clear();
			return null;
		}

		return (pb.authStore.record as unknown as PocketBaseUserRecord | null) ?? null;
	}
}
