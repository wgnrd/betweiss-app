migrate(
	(app) => {
		const collection = app.findCollectionByNameOrId("wagers");

		collection.fields.add(
			new BoolField({
				name: "is_seed",
				required: false,
			}),
		);

		app.save(collection);
	},
	(app) => {
		const collection = app.findCollectionByNameOrId("wagers");

		collection.fields.add(
			new BoolField({
				name: "is_seed",
				required: true,
			}),
		);

		app.save(collection);
	},
);
