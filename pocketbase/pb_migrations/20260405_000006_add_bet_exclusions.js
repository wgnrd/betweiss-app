migrate(
	(app) => {
		const bets = app.findCollectionByNameOrId("bets");
		bets.fields.add(
			new TextField({
				id: "text2026040501",
				name: "excluded_user_ids",
				required: false,
				max: 5000,
			}),
		);
		app.save(bets);
	},
	(app) => {
		const bets = app.findCollectionByNameOrId("bets");
		bets.fields.removeById("text2026040501");
		app.save(bets);
	},
);
