migrate(
	(app) => {
		const collection = app.findCollectionByNameOrId("bets");

		collection.fields.add(
			new NumberField({
				id: "number2505081857",
				name: "burned_on_settlement",
				required: false,
				min: 0,
			}),
			new BoolField({
				id: "bool1040830670",
				name: "creation_bonus_awarded",
				required: false,
			}),
			new BoolField({
				id: "bool1859409728",
				name: "engagement_bonus_awarded",
				required: false,
			}),
			new BoolField({
				id: "bool3018123654",
				name: "settlement_bonus_awarded",
				required: false,
			}),
			new BoolField({
				id: "bool3823248138",
				name: "seed_refund_awarded",
				required: false,
			}),
		);

		app.save(collection);
	},
	(app) => {
		const collection = app.findCollectionByNameOrId("bets");

		collection.fields.add(
			new NumberField({
				id: "number2505081857",
				name: "burned_on_settlement",
				required: true,
				min: 0,
			}),
			new BoolField({
				id: "bool1040830670",
				name: "creation_bonus_awarded",
				required: true,
			}),
			new BoolField({
				id: "bool1859409728",
				name: "engagement_bonus_awarded",
				required: true,
			}),
			new BoolField({
				id: "bool3018123654",
				name: "settlement_bonus_awarded",
				required: true,
			}),
			new BoolField({
				id: "bool3823248138",
				name: "seed_refund_awarded",
				required: true,
			}),
		);

		app.save(collection);
	},
);
