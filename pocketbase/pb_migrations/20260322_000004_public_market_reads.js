migrate(
	(app) => {
		for (const name of ["bets", "bet_options", "wagers"]) {
			const collection = app.findCollectionByNameOrId(name);
			collection.listRule = "";
			collection.viewRule = "";
			app.save(collection);
		}
	},
	(app) => {
		for (const name of ["bets", "bet_options", "wagers"]) {
			const collection = app.findCollectionByNameOrId(name);
			collection.listRule = "@request.auth.id != ''";
			collection.viewRule = "@request.auth.id != ''";
			app.save(collection);
		}
	},
);
