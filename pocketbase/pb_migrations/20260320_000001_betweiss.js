migrate(
	(app) => {
		app.importCollections(
			[
				{
					name: "users",
					type: "auth",
					listRule: "@request.auth.id != ''",
					viewRule: "@request.auth.id = id",
					createRule: "",
					updateRule: null,
					deleteRule: null,
					fields: [
						{
							name: "display_name",
							type: "text",
							required: true,
							max: 80,
						},
						{
							name: "wallet_balance",
							type: "number",
							required: false,
							min: 0,
						},
						{
							name: "total_claimed",
							type: "number",
							required: false,
							min: 0,
						},
						{
							name: "total_burned",
							type: "number",
							required: false,
							min: 0,
						},
						{
							name: "last_claim_day",
							type: "text",
							required: false,
							max: 32,
						},
						{
							name: "claim_streak",
							type: "number",
							required: false,
							min: 0,
						},
						{
							name: "best_claim_streak",
							type: "number",
							required: false,
							min: 0,
						},
					],
				},
				{
					name: "bets",
					type: "base",
					listRule: "@request.auth.id != ''",
					viewRule: "@request.auth.id != ''",
					createRule: null,
					updateRule: null,
					deleteRule: null,
					fields: [
						{ name: "title", type: "text", required: true, max: 140 },
						{ name: "category", type: "text", required: true, max: 60 },
						{ name: "description", type: "text", required: true, max: 1000 },
						{ name: "creator_id", type: "text", required: true, max: 32 },
						{ name: "creator_name", type: "text", required: true, max: 80 },
						{ name: "close_time", type: "date", required: true },
						{ name: "creator_seed_amount", type: "number", required: true, min: 0 },
						{ name: "resolved_option", type: "text", required: false, max: 32 },
						{ name: "resolved_at", type: "date", required: false },
						{ name: "burned_on_settlement", type: "number", required: false, min: 0 },
						{ name: "creation_bonus_awarded", type: "bool", required: false },
						{ name: "engagement_bonus_awarded", type: "bool", required: false },
						{ name: "settlement_bonus_awarded", type: "bool", required: false },
						{ name: "seed_refund_awarded", type: "bool", required: false },
					],
					indexes: [
						"CREATE INDEX idx_bets_creator_id ON bets (creator_id)",
						"CREATE INDEX idx_bets_close_time ON bets (close_time)",
					],
				},
				{
					name: "bet_options",
					type: "base",
					listRule: "@request.auth.id != ''",
					viewRule: "@request.auth.id != ''",
					createRule: null,
					updateRule: null,
					deleteRule: null,
					fields: [
						{ name: "bet_id", type: "text", required: true, max: 32 },
						{ name: "name", type: "text", required: true, max: 120 },
						{ name: "total_staked", type: "number", required: true, min: 0 },
					],
					indexes: ["CREATE INDEX idx_bet_options_bet_id ON bet_options (bet_id)"],
				},
				{
					name: "wagers",
					type: "base",
					listRule: "@request.auth.id != ''",
					viewRule: "@request.auth.id != ''",
					createRule: null,
					updateRule: null,
					deleteRule: null,
					fields: [
						{ name: "bet_id", type: "text", required: true, max: 32 },
						{ name: "option_id", type: "text", required: true, max: 32 },
						{ name: "bettor_id", type: "text", required: false, max: 32 },
						{ name: "bettor_name", type: "text", required: true, max: 80 },
						{ name: "amount", type: "number", required: true, min: 0 },
						{ name: "is_seed", type: "bool", required: false },
					],
					indexes: [
						"CREATE INDEX idx_wagers_bet_id ON wagers (bet_id)",
						"CREATE INDEX idx_wagers_option_id ON wagers (option_id)",
						"CREATE INDEX idx_wagers_bettor_id ON wagers (bettor_id)",
					],
				},
				{
					name: "daily_claims",
					type: "base",
					listRule: "@request.auth.id = user_id",
					viewRule: "@request.auth.id = user_id",
					createRule: null,
					updateRule: null,
					deleteRule: null,
					fields: [
						{ name: "user_id", type: "text", required: true, max: 32 },
						{ name: "claim_day", type: "text", required: true, max: 32 },
						{ name: "amount", type: "number", required: true, min: 0 },
					],
					indexes: [
						"CREATE UNIQUE INDEX idx_daily_claims_user_day ON daily_claims (user_id, claim_day)",
					],
				},
			],
			false,
		);
	},
	(app) => {
		const collectionNames = ["daily_claims", "wagers", "bet_options", "bets", "users"];

		for (const name of collectionNames) {
			try {
				const collection = app.findCollectionByNameOrId(name);
				app.delete(collection);
			} catch {}
		}
	},
);
