migrate(
	(app) => {
		const bets = app.findCollectionByNameOrId("bets");
		bets.fields.add(
			new TextField({
				id: "text2026040502",
				name: "cancelled_at",
				required: false,
				max: 64,
			}),
		);
		app.save(bets);
	},
	(app) => {
		const bets = app.findCollectionByNameOrId("bets");
		bets.fields.removeById("text2026040502");
		app.save(bets);
	},
);
