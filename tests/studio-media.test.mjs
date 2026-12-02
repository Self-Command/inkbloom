import assert from "node:assert/strict";
import {
	access,
	mkdir,
	mkdtemp,
	readFile,
	symlink,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import sharp from "sharp";
import {
	createStudioMediaService,
	StudioMediaError,
} from "../src/integration/studio-media.ts";
import {
	createStudioMediaAssetService,
	StudioMediaAssetError,
} from "../src/integration/studio-media-assets.ts";

async function fixture() {
	const root = await mkdtemp(join(tmpdir(), "inkbloom-media-"));
	const album = join(root, "public", "images", "albums", "TestAlbum");
	await mkdir(album, { recursive: true });
	await writeFile(
		join(album, "info.json"),
		`${JSON.stringify(
			{
				title: "Test album",
				description: "Fixture album",
				cover: "cover.webp",
				date: "2026-11-30",
				tags: ["test"],
			},
			null,
			2,
		)}\n`,
	);
	const cover = await sharp({
		create: {
			width: 32,
			height: 24,
			channels: 3,
			background: "#315c8c",
		},
	})
		.webp()
		.toBuffer();
	await writeFile(join(album, "cover.webp"), cover);
	return { root, album, cover };
}

test("media service uploads decoded images only into a fixed album", async () => {
	const { root, album } = await fixture();
	const service = createStudioMediaService(root);
	const before = await service.load();
	assert.deepEqual(
		before.targets.map((target) => target.id),
		["TestAlbum"],
	);

	const png = await sharp({
		create: {
			width: 40,
			height: 30,
			channels: 4,
			background: { r: 34, g: 126, b: 94, alpha: 1 },
		},
	})
		.png()
		.toBuffer();
	const uploaded = await service.upload({
		albumId: "TestAlbum",
		fileName: "照片 一.png",
		dataUrl: `data:image/png;base64,${png.toString("base64")}`,
	});
	assert.equal(uploaded.asset.albumId, "TestAlbum");
	assert.equal(uploaded.asset.format, "PNG");
	assert.match(uploaded.asset.url, /^\/images\/albums\/TestAlbum\//);
	await access(join(album, uploaded.asset.name));

	await assert.rejects(
		service.upload({
			albumId: "../../outside",
			fileName: "escape.png",
			dataUrl: `data:image/png;base64,${png.toString("base64")}`,
		}),
		(error) => error instanceof StudioMediaError && error.status === 404,
	);
	await assert.rejects(
		service.upload({
			albumId: "TestAlbum",
			fileName: "fake.png",
			dataUrl: `data:image/png;base64,${Buffer.from("not an image").toString("base64")}`,
		}),
		(error) => error instanceof StudioMediaError && error.status === 422,
	);
});

test("media deletion is recoverable and cover files are protected", async () => {
	const { root, album } = await fixture();
	const service = createStudioMediaService(root);
	const png = await sharp({
		create: {
			width: 20,
			height: 20,
			channels: 3,
			background: "#a33c62",
		},
	})
		.png()
		.toBuffer();
	const uploaded = await service.upload({
		albumId: "TestAlbum",
		fileName: "recoverable.png",
		dataUrl: `data:image/png;base64,${png.toString("base64")}`,
	});
	const afterDelete = await service.moveToTrash(uploaded.asset.url);
	assert.equal(
		afterDelete.assets.some((asset) => asset.url === uploaded.asset.url),
		false,
	);
	assert.equal(afterDelete.trash.length, 1);
	await assert.rejects(access(join(album, uploaded.asset.name)));

	const restored = await service.restore(afterDelete.trash[0].id);
	assert.equal(
		restored.assets.some((asset) => asset.url === uploaded.asset.url),
		true,
	);
	assert.equal(restored.trash.length, 0);
	await access(join(album, uploaded.asset.name));

	const coverUrl = restored.assets.find(
		(asset) => asset.name === "cover.webp",
	)?.url;
	assert.ok(coverUrl);
	await assert.rejects(
		service.moveToTrash(coverUrl),
		(error) => error instanceof StudioMediaError && error.status === 409,
	);
});

test("media snapshot contains only real indexed files and no traversal records", async () => {
	const { root } = await fixture();
	const snapshot = await createStudioMediaService(root).load();
	for (const asset of snapshot.assets) {
		assert.match(asset.url, /^\/images\/albums\/[^/]+\/[^/]+$/);
		assert.equal(asset.name.includes("/"), false);
		assert.equal(asset.name.includes("\\"), false);
	}
	assert.equal(
		(
			await readFile(
				join(root, "public", "images", "albums", "TestAlbum", "info.json"),
				"utf8",
			)
		).includes("Fixture album"),
		true,
	);
});

test("album metadata supports create, hash-safe edit and recoverable delete", async () => {
	const { root } = await fixture();
	const service = createStudioMediaService(root);
	const created = await service.createAlbum({
		albumId: "Trip2026",
		title: "Trip 2026",
		description: "A real fixture album",
		date: "2026-11-30",
		location: "Shanghai",
		tags: ["travel", "night"],
		layout: "grid",
		columns: 4,
		hidden: false,
		password: "secret",
		passwordHint: "trip",
	});
	assert.equal(created.album.title, "Trip 2026");
	assert.equal(created.album.passwordSet, true);
	assert.equal(created.album.columns, 4);
	await assert.rejects(
		service.createAlbum({ albumId: "Trip2026", title: "Duplicate" }),
		/exists|已存在|存在/,
	);

	const updated = await service.updateAlbum({
		albumId: "Trip2026",
		expectedHash: created.album.hash,
		title: "Trip 2026 revised",
		clearPassword: true,
	});
	assert.equal(updated.album.title, "Trip 2026 revised");
	assert.equal(updated.album.passwordSet, false);
	assert.match(updated.album.hash, /^[a-f0-9]{64}$/);
	await assert.rejects(
		service.updateAlbum({
			albumId: "Trip2026",
			expectedHash: created.album.hash,
			title: "stale",
		}),
		(error) => error instanceof StudioMediaError && error.status === 409,
	);

	const deleted = await service.deleteAlbum("Trip2026", updated.album.hash);
	assert.equal(
		deleted.managedAlbums.some((album) => album.id === "Trip2026"),
		false,
	);
	assert.equal(deleted.albumTrash.length, 1);
	const restored = await service.restoreAlbum(deleted.albumTrash[0].id);
	assert.equal(
		restored.managedAlbums.some((album) => album.id === "Trip2026"),
		true,
	);
	assert.equal(restored.albumTrash.length, 0);
});

test("cover workflow converts a real album image and rejects path escapes", async () => {
	const { root } = await fixture();
	const service = createStudioMediaService(root);
	const album = await service.createAlbum({
		albumId: "CoverTest",
		title: "Cover Test",
	});
	const png = await sharp({
		create: {
			width: 80,
			height: 50,
			channels: 3,
			background: "#d16aa0",
		},
	})
		.png()
		.toBuffer();
	const uploaded = await service.upload({
		albumId: "CoverTest",
		fileName: "cover-source.png",
		dataUrl: `data:image/png;base64,${png.toString("base64")}`,
	});
	await service.setAlbumCover(
		"CoverTest",
		uploaded.asset.url,
		album.album.hash,
	);
	const after = await service.load();
	const cover = after.managedAlbums.find((entry) => entry.id === "CoverTest");
	assert.ok(cover);
	assert.match(cover.coverName, /^cover-[a-f0-9]{12}\.webp$/);
	assert.equal(cover.cover, `/images/albums/CoverTest/${cover.coverName}`);
	const metadata = await sharp(
		join(root, "public", "images", "albums", "CoverTest", cover.coverName),
	).metadata();
	assert.equal(metadata.format, "webp");
	await assert.rejects(
		service.setAlbumCover(
			"CoverTest",
			"/images/albums/..%2F..%2Fsecret.png",
			cover.hash,
		),
		/无效|编码|路径/,
	);
});

test("photo metadata and ordering round-trip through album info.json", async () => {
	const { root } = await fixture();
	const service = createStudioMediaService(root);
	await service.createAlbum({
		albumId: "PhotoMeta",
		title: "Photo metadata",
	});
	const png = await sharp({
		create: {
			width: 24,
			height: 24,
			channels: 3,
			background: "#4f789f",
		},
	})
		.png()
		.toBuffer();
	for (const name of ["photo-a.png", "photo-b.png", "photo-c.png"])
		await service.upload({
			albumId: "PhotoMeta",
			fileName: name,
			dataUrl: `data:image/png;base64,${png.toString("base64")}`,
		});
	const before = (await service.load()).managedAlbums.find(
		(album) => album.id === "PhotoMeta",
	);
	assert.ok(before);
	assert.ok(before.photoOrder.length >= 1);
	const order = [...before.photoOrder].reverse();
	const first = order[0];
	const updated = await service.updatePhotos({
		albumId: "PhotoMeta",
		expectedHash: before.hash,
		order,
		metadata: {
			[first]: {
				alt: "替代文本",
				title: "排序后的第一张",
				tags: ["fixture", "meta"],
			},
		},
	});
	assert.deepEqual(updated.album.photoOrder, order);
	assert.deepEqual(updated.album.photoMetadata[first], {
		alt: "替代文本",
		title: "排序后的第一张",
		tags: ["fixture", "meta"],
	});
	const raw = JSON.parse(
		await readFile(
			join(root, "public", "images", "albums", "PhotoMeta", "info.json"),
			"utf8",
		),
	);
	assert.deepEqual(raw.photoOrder, order);
	assert.equal(raw.photoMetadata[first].alt, "替代文本");
	await assert.rejects(
		service.updatePhotos({
			albumId: "PhotoMeta",
			expectedHash: before.hash,
			order,
			metadata: {},
		}),
		(error) => error instanceof StudioMediaError && error.status === 409,
	);
});

test("insert media assets upload images, videos and audio with UUID paths", async () => {
	const root = await mkdtemp(join(tmpdir(), "inkbloom-media-assets-"));
	const service = createStudioMediaAssetService(root);
	const png = await sharp({
		create: {
			width: 40,
			height: 30,
			channels: 4,
			background: { r: 44, g: 92, b: 140, alpha: 1 },
		},
	})
		.png()
		.toBuffer();
	const image = await service.upload({
		kind: "image",
		fileName: "../../写作图片.png",
		dataUrl: `data:image/png;base64,${png.toString("base64")}`,
	});
	assert.equal(image.kind, "image");
	assert.equal(image.mime, "image/png");
	assert.equal(image.name, "写作图片.png");
	assert.equal(image.width, 40);
	assert.equal(image.height, 30);
	assert.match(image.url, /^\/assets\/uploads\/image\/[a-f0-9-]{36}\.png$/);
	await access(join(root, "public", image.url));

	const mp4 = Buffer.from("00000018667479706d70343200000000", "hex");
	const video = await service.upload({
		kind: "video",
		fileName: "clip.mp4",
		dataUrl: `data:video/mp4;base64,${mp4.toString("base64")}`,
	});
	assert.equal(video.kind, "video");
	assert.match(video.url, /^\/assets\/uploads\/video\/[a-f0-9-]{36}\.mp4$/);

	const mp3 = Buffer.concat([Buffer.from("ID3"), Buffer.alloc(48)]);
	const audio = await service.upload({
		kind: "audio",
		fileName: "voice.mp3",
		dataUrl: `data:audio/mpeg;base64,${mp3.toString("base64")}`,
	});
	assert.equal(audio.kind, "audio");
	assert.match(audio.url, /^\/assets\/uploads\/audio\/[a-f0-9-]{36}\.mp3$/);

	assert.equal((await service.list()).length, 3);
	assert.deepEqual(
		(await service.list("video")).map((asset) => asset.id),
		[video.id],
	);
});

test("insert media rejects spoofed MIME, oversized files and invalid payloads", async () => {
	const root = await mkdtemp(join(tmpdir(), "inkbloom-media-assets-"));
	const service = createStudioMediaAssetService(root, { image: 32 });
	const mp4 = Buffer.from("00000018667479706d70343200000000", "hex");
	await assert.rejects(
		service.upload({
			kind: "image",
			fileName: "fake.png",
			dataUrl: `data:image/png;base64,${mp4.toString("base64")}`,
		}),
		(error) => error instanceof StudioMediaAssetError && error.status === 422,
	);
	const wav = Buffer.concat([
		Buffer.from("RIFF"),
		Buffer.alloc(4),
		Buffer.from("WAVE"),
		Buffer.alloc(32),
	]);
	await assert.rejects(
		service.upload({
			kind: "audio",
			fileName: "wrong.mp3",
			dataUrl: `data:audio/mpeg;base64,${wav.toString("base64")}`,
		}),
		/mime|MIME|不一致/i,
	);
	const png = await sharp({
		create: {
			width: 80,
			height: 80,
			channels: 3,
			background: "#315c8c",
		},
	})
		.png()
		.toBuffer();
	await assert.rejects(
		service.upload({
			kind: "image",
			fileName: "large.png",
			dataUrl: `data:image/png;base64,${png.toString("base64")}`,
		}),
		(error) => error instanceof StudioMediaAssetError && error.status === 413,
	);
	await assert.rejects(
		service.upload({
			kind: "image",
			fileName: "bad.png",
			dataUrl: "https://example.com/image.png",
		}),
		/data URL/,
	);
});

test("insert media listing ignores symlinks and directories even with valid names", async () => {
	const root = await mkdtemp(join(tmpdir(), "inkbloom-media-assets-"));
	const service = createStudioMediaAssetService(root);
	const png = await sharp({
		create: {
			width: 20,
			height: 20,
			channels: 3,
			background: "#4f789f",
		},
	})
		.png()
		.toBuffer();
	await service.upload({
		kind: "image",
		fileName: "real.png",
		dataUrl: `data:image/png;base64,${png.toString("base64")}`,
	});
	const imageDirectory = join(root, "public", "assets", "uploads", "image");
	const outside = join(root, "outside.png");
	await writeFile(outside, png);
	const linkId = "11111111-1111-4111-8111-111111111111";
	try {
		await symlink(outside, join(imageDirectory, `${linkId}.png`), "file");
	} catch (error) {
		if (
			!error ||
			typeof error !== "object" ||
			!("code" in error) ||
			!["EPERM", "EACCES", "UNKNOWN"].includes(String(error.code))
		)
			throw error;
	}
	await mkdir(join(imageDirectory, "22222222-2222-4222-8222-222222222222.png"));
	const listed = await service.list("image");
	assert.equal(listed.length, 1);
	assert.equal(listed[0].name, "real.png");
});
