/** AFFiNE 92fa9106 frontend adaptation, MIT (see molecules/affine/LICENSE.affine).
 * Composition: AppContainer/BrowserLayout → RootAppSidebar → WorkbenchRoot/
 * RouteContainer. Application services are replaced with supplied repository
 * data and browser-local state; donor controls/style modules are retained. */

import * as sidebar from "@components/molecules/affine/sidebar.css";
import {
	Button,
	Icon,
	IconButton,
	Input,
	MenuItem,
	Select,
} from "@components/molecules/affine/ui";
import * as viewStyles from "@components/molecules/affine/view.css";
import { THEME_CHANGE_EVENT } from "@constants/constants";
import Key from "@i18n/i18nKey";
import { getStoredTheme, setTheme } from "@utils/setting-utils";
import { url } from "@utils/url-utils";
import { type ReactElement, useEffect, useRef, useState } from "react";
import { profileConfig } from "@/config/profileConfig";
import { siteConfig } from "@/config/siteConfig";
import type { LIGHT_DARK_MODE } from "@/types/config";
import { studioText as i18n, STUDIO_LANGUAGE } from "./studio-locale";
import { studioViewRenderers } from "./studio-view-renderers";
import {
	getStudioView,
	studioNavigationViews,
	studioViewLabel,
	studioViewPath,
} from "./studio-views";
import type { StudioPageProps, StudioView } from "./types";
import "./studio.css";
import "./studio-signout.css";
export default function StudioApp({
	view,
	...data
}: StudioPageProps & { view: StudioView }): ReactElement {
	const [searchOpen, setSearchOpen] = useState(false);
	const [query, setQuery] = useState("");
	const [mode, setMode] = useState<LIGHT_DARK_MODE>("auto");
	const [help, setHelp] = useState(false);
	const [ready, setReady] = useState(false);
	useEffect(() => {
		setReady(true);
	}, []);
	const dialogRef = useRef<HTMLDialogElement>(null);
	const searchRef = useRef<HTMLButtonElement>(null);
	const appRef = useRef<HTMLDivElement>(null);
	const current = getStudioView(view);
	const currentLabel = studioViewLabel(current.id, STUDIO_LANGUAGE);
	const CurrentView = studioViewRenderers[view];
	useEffect(() => {
		const sync = () => setMode(getStoredTheme());
		sync();
		const key = (e: KeyboardEvent) => {
			if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
				e.preventDefault();
				setSearchOpen((v) => !v);
			}
			if (e.key === "Escape") {
				setSearchOpen(false);
				setHelp(false);
			}
		};
		window.addEventListener("keydown", key);
		window.addEventListener(THEME_CHANGE_EVENT, sync);
		return () => {
			window.removeEventListener("keydown", key);
			window.removeEventListener(THEME_CHANGE_EVENT, sync);
		};
	}, []);
	useEffect(() => {
		const viewport = window.visualViewport;
		const resize = () =>
			appRef.current?.style.setProperty(
				"--as-viewport-height",
				`${viewport?.height ?? window.innerHeight}px`,
			);
		resize();
		viewport?.addEventListener("resize", resize);
		window.addEventListener("resize", resize);
		return () => {
			viewport?.removeEventListener("resize", resize);
			window.removeEventListener("resize", resize);
		};
	}, []);
	useEffect(() => {
		if (searchOpen) dialogRef.current?.showModal();
		else if (dialogRef.current?.open) {
			dialogRef.current.close();
			searchRef.current?.focus();
		}
	}, [searchOpen]);
	const found = data.documents
		.filter((d) =>
			`${d.title} ${d.tags.join(" ")}`
				.toLocaleLowerCase()
				.includes(query.toLocaleLowerCase()),
		)
		.slice(0, 8);
	if (current.shell === "fullscreen")
		return (
			<div
				ref={appRef}
				className="as-app as-librechat-page"
				data-no-swup
				data-studio-ready={ready ? "true" : undefined}
			>
				<CurrentView {...data} />
			</div>
		);
	return (
		<div
			ref={appRef}
			className="as-app"
			data-no-swup
			data-pagefind-ignore
			data-studio-ready={ready ? "true" : undefined}
		>
			<a className="as-skip" href="#studio-main">
				{i18n(Key.asSkip)}
			</a>
			<aside className={`as-sidebar ${sidebar.navWrapperStyle}`}>
				<div className="as-workspace">
					<a href={url("/studio/")}>
						<span className="as-workspace-avatar">
							{siteConfig.title.slice(0, 1)}
						</span>
						<strong>{siteConfig.title}</strong>
					</a>
					<span className="as-workspace-dot" title={i18n(Key.asDisconnected)} />
				</div>
				<div className="as-sidebar-tools">
					<button
						ref={searchRef}
						type="button"
						className="as-search-launch"
						onClick={() => setSearchOpen(true)}
					>
						<Icon name="search" size={18} />
						<span>{i18n(Key.asSearch)}</span>
						<kbd>Ctrl K</kbd>
					</button>
					<Button
						href={url("/studio/write/?new=1")}
						variant="secondary"
						prefix={<Icon name="plus" size={17} />}
						block
					>
						{i18n(Key.asNew)}
					</Button>
				</div>
				<div className="as-nav-scroll">
					<nav className="as-navigation" aria-label={i18n(Key.asWorkspace)}>
						{studioNavigationViews.map((n) => (
							<MenuItem
								key={n.id}
								active={n.id === view}
								href={url(n.path)}
								icon={<Icon name={n.icon} />}
							>
								{studioViewLabel(n.id, STUDIO_LANGUAGE)}
							</MenuItem>
						))}
					</nav>
					<section className="as-sidebar-section">
						<h2>
							{i18n(Key.asFavorites)}
							<Icon name="star" size={14} />
						</h2>
						{data.documents.slice(0, 3).map((d) => (
							<MenuItem
								key={d.id}
								href={url(`/studio/write/?doc=${encodeURIComponent(d.id)}`)}
								icon={<Icon name="doc" size={18} />}
							>
								{d.title}
							</MenuItem>
						))}
					</section>
					<section className="as-sidebar-section">
						<h2>{i18n(Key.asCollections)}</h2>
						{[...new Set(data.documents.map((d) => d.category).filter(Boolean))]
							.slice(0, 4)
							.map((category) => (
								<MenuItem
									key={category}
									href={url(
										`/studio/?category=${encodeURIComponent(category)}`,
									)}
									icon={<Icon name="folder" size={18} />}
								>
									{category}
								</MenuItem>
							))}
					</section>
				</div>
				<div className="as-sidebar-bottom">
					<a
						className="as-repository"
						href="https://github.com/Self-Command/inkbloom"
						target="_blank"
						rel="noreferrer"
					>
						<Icon name="git" size={19} />
						<span>
							<strong>Self-Command / Inkbloom</strong>
							<small>
								main <span>·</span> {i18n(Key.asDisconnected)}
							</small>
						</span>
						<Icon name="external" size={14} />
					</a>
					<div className="as-account">
						<span className="as-profile-avatar">
							{profileConfig.name.slice(0, 1)}
						</span>
						<span>{profileConfig.name}</span>
						<IconButton
							label={i18n(Key.asBack)}
							icon={<Icon name="external" size={18} />}
							onClick={() => {
								location.href = url("/");
							}}
						/>
						<IconButton
							label={i18n(Key.asHelp)}
							icon={<Icon name="info" size={18} />}
							onClick={() => setHelp((v) => !v)}
						/>
						<a className="as-signout" href={url("/studio/logout")}>
							退出
						</a>
					</div>
				</div>
			</aside>
			<main
				id="studio-main"
				aria-label={currentLabel}
				className={`as-main ${viewStyles.root}`}
			>
				<header className={`as-view-header ${viewStyles.header}`}>
					<div className="as-breadcrumb">
						<Icon name={current.icon} size={19} />
						<span>{currentLabel}</span>
						{current.workspaceCrumb && (
							<>
								<span className="as-crumb-divider">/</span>
								<span className="as-crumb-muted">{i18n(Key.asWorkspace)}</span>
							</>
						)}
					</div>
					<div className="as-header-actions">
						<Button
							variant="plain"
							href={url(studioViewPath("ai"))}
							prefix={<Icon name="ai" size={18} />}
						>
							{i18n(Key.asAITitle)}
						</Button>
						<span className="as-header-rule" />
						<Select
							label={i18n(Key.asTheme)}
							value={mode}
							onChange={(v) => {
								setTheme(v as LIGHT_DARK_MODE);
								setMode(v as LIGHT_DARK_MODE);
							}}
							options={[
								{ value: "light", label: i18n(Key.asLight) },
								{ value: "dark", label: i18n(Key.asDark) },
								{ value: "auto", label: i18n(Key.asSystem) },
							]}
						/>
					</div>
				</header>
				<div className={`as-route-body as-route-${view}`}>
					<CurrentView {...data} />
				</div>
			</main>
			<dialog
				ref={dialogRef}
				className="as-command-dialog"
				onCancel={() => setSearchOpen(false)}
				onKeyDown={(event) => {
					if (event.key === "Escape") setSearchOpen(false);
				}}
				onClick={(e) => {
					if (e.target === e.currentTarget) setSearchOpen(false);
				}}
				aria-label={i18n(Key.asSearch)}
			>
				<div className="as-command-search">
					<Input
						autoFocus
						value={query}
						onChange={setQuery}
						label={i18n(Key.asSearch)}
						placeholder={i18n(Key.asSearch)}
						prefix={<Icon name="search" />}
					/>
					<IconButton
						label={i18n(Key.asClose)}
						icon={<Icon name="close" />}
						onClick={() => setSearchOpen(false)}
					/>
				</div>
				<p>{i18n(Key.asSearchHint)}</p>
				<div className="as-command-results">
					{found.map((d) => (
						<MenuItem
							key={d.id}
							href={url(`/studio/write/?doc=${encodeURIComponent(d.id)}`)}
							icon={<Icon name="doc" />}
						>
							{d.title}
						</MenuItem>
					))}
					{!found.length && <p>{i18n(Key.asSearchEmpty)}</p>}
				</div>
				<footer>
					<kbd>Esc</kbd> {i18n(Key.asClose)}
				</footer>
			</dialog>
			{help && (
				<div className="as-help" role="status">
					<strong>{i18n(Key.asHelp)}</strong>
					<p>
						<span>{i18n(Key.asSearchShortcut)}</span>
						<kbd>Ctrl K</kbd>
					</p>
					<p>
						<span>{i18n(Key.asShare)}</span>
						<kbd>Ctrl S</kbd>
					</p>
					<IconButton
						label={i18n(Key.asClose)}
						icon={<Icon name="close" size={16} />}
						onClick={() => setHelp(false)}
					/>
				</div>
			)}
		</div>
	);
}
