migrate(
	(app) => {
		const bets = app.findCollectionByNameOrId("bets");
		bets.fields.add(
			new TextField({
				id: "text3244217001",
				name: "created_at",
				required: false,
				max: 64,
			}),
		);
		app.save(bets);

		const wagers = app.findCollectionByNameOrId("wagers");
		wagers.fields.add(
			new TextField({
				id: "text3244217002",
				name: "created_at",
				required: false,
				max: 64,
			}),
		);
		app.save(wagers);

		const dailyClaims = app.findCollectionByNameOrId("daily_claims");
		dailyClaims.fields.add(
			new TextField({
				id: "text3244217003",
				name: "created_at",
				required: false,
				max: 64,
			}),
		);
		app.save(dailyClaims);

		try {
			const existingClaims = app.findRecordsByFilter("daily_claims", "created_at = ''", "", 500, 0);

			for (const claim of existingClaims) {
				const claimDay = claim.getString("claim_day");
				if (!claimDay) {
					continue;
				}

				claim.set("created_at", `${claimDay}T00:00:00.000Z`);
				app.save(claim);
			}
		} catch {}
	},
	(app) => {
		const bets = app.findCollectionByNameOrId("bets");
		bets.fields.removeById("text3244217001");
		app.save(bets);

		const wagers = app.findCollectionByNameOrId("wagers");
		wagers.fields.removeById("text3244217002");
		app.save(wagers);

		const dailyClaims = app.findCollectionByNameOrId("daily_claims");
		dailyClaims.fields.removeById("text3244217003");
		app.save(dailyClaims);
	},
);
