import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { parse } from "yaml";

const dataProvider = await import(
	"../tools/librechat/packages/data-provider/dist/index.mjs"
);

test("DeepSeek reasoning levels are declared as capability discovery, not YAML values", async () => {
	const config = parse(
		await readFile(
			new URL("../tools/librechat/librechat.yaml", import.meta.url),
			"utf8",
		),
	);
	const deepseek = config.endpoints.custom.find(
		(endpoint) => endpoint.name === "DeepSeek",
	);

	assert.equal(deepseek.customParams.reasoningCatalog, true);
	assert.equal(
		deepseek.customParams.paramDefinitions?.some(
			(definition) => definition.key === "reasoning_effort",
		) ?? false,
		false,
	);
});

test("the effort controls change with the selected model's provider metadata", () => {
	const settings =
		dataProvider.paramSettings[dataProvider.EModelEndpoint.openAI];
	const resolve = (modelReasoning) =>
		dataProvider
			.applyModelAwareDefaults(
				settings,
				dataProvider.EModelEndpoint.openAI,
				"provider-model",
				undefined,
				modelReasoning,
			)
			.find((setting) => setting.key === "reasoning_effort");

	const flash = resolve({
		efforts: ["low", "high", "max"],
		defaultEffort: "high",
	});
	assert.deepEqual(flash.options, ["", "low", "high", "max"]);
	assert.equal(flash.default, "high");

	const pro = resolve({
		efforts: ["medium", "max"],
		defaultEffort: "max",
	});
	assert.deepEqual(pro.options, ["", "medium", "max"]);
	assert.equal(pro.default, "max");
});

test("a catalog-backed DeepSeek model is not hidden by OpenAI family-name heuristics", () => {
	const setting = dataProvider.resolveReasoningSettingForTarget({
		endpoint: dataProvider.EModelEndpoint.custom,
		model: "deepseek-v4-pro",
		isAgent: true,
		defaultParamsEndpoint: dataProvider.EModelEndpoint.openAI,
		reasoningFormat: dataProvider.ReasoningParameterFormat.reasoningEffort,
		paramDefinitions: [],
		modelReasoning: {
			efforts: ["low", "high", "max"],
			defaultEffort: "high",
		},
	});

	assert.equal(setting.default, "high");
	assert.deepEqual(setting.options, ["", "low", "high", "max"]);
});
