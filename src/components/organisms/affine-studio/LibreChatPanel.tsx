import { Button, Icon } from "@components/molecules/affine/ui";
import { THEME_CHANGE_EVENT } from "@constants/constants";
import { setTheme } from "@utils/setting-utils";
import { url } from "@utils/url-utils";
import {
	type ReactElement,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import type { LIGHT_DARK_MODE } from "@/types/config";
import {
	type LifecycleFileState,
	lifecycleFile,
} from "./content-lifecycle-client";
import { composeStudioDocument } from "./editor-adapter";
import { ensureLibreChatSession } from "./librechat-session";
import {
	collectLibreChatTheme,
	getLibreChatTarget,
	libreChatFrameUrl,
	readLibreChatRoute,
	rememberLibreChatRoute,
} from "./librechat-theme";
import type { StudioDocument } from "./types";
import "./librechat-view.css";

type AiServiceState = "checking" | "ready" | "unreachable" | "error";
const UI_PROBE_TIMEOUT_MS = 10_000;
const SESSION_RECOVERY_LIMIT = 3;

async function probeAiService(
	signal: AbortSignal,
): Promise<{ reachable: boolean; startCommand: string }> {
	const response = await fetch(url("/__studio/ai-status/"), {
		cache: "no-store",
		signal,
	});
	if (!response.ok) throw new Error(String(response.status));
	const payload = (await response.json()) as {
		reachable?: unknown;
		startCommand?: unknown;
	};
	return {
		reachable: payload.reachable === true,
		startCommand:
			typeof payload.startCommand === "string"
				? payload.startCommand
				: "pnpm studio:ai",
	};
}

export default function LibreChatPanel({
	document,
	selection,
	label,
	onSourceChanged,
}: {
	document: StudioDocument;
	selection?: string;
	label: string;
	onSourceChanged?: (file: LifecycleFileState) => void;
}): ReactElement {
	const frame = useRef<HTMLIFrameElement>(null);
	const [target, setTarget] = useState<ReturnType<
		typeof getLibreChatTarget
	> | null>(null);
	const [entryRoute, setEntryRoute] = useState("/");
	const latest = useRef({ document, selection });
	const [service, setService] = useState<AiServiceState>("checking");
	const [checking, setChecking] = useState(true);
	const [startCommand, setStartCommand] = useState("pnpm studio:ai");
	const [connected, setConnected] = useState(false);
	const [slow, setSlow] = useState(false);
	const [reloadKey, setReloadKey] = useState(0);
	const authRecoveries = useRef(0);
	const contextSignature = useRef("");
	const contextRevision = useRef(0);
	latest.current = { document, selection };
	useEffect(() => {
		setTarget(getLibreChatTarget());
		setEntryRoute(readLibreChatRoute());
	}, []);
	useEffect(() => {
		if (reloadKey > 0) setEntryRoute(readLibreChatRoute());
	}, [reloadKey]);
	const sendContext = useCallback(async () => {
		if (!target) return;
		const revision = ++contextRevision.current;
		const current = latest.current;
		let sourceHash = current.document.sourceHash ?? null;
		if (current.document.sourcePath) {
			try {
				const response = await fetch(
					url(
						`/__studio/content/file?${new URLSearchParams({
							path: current.document.sourcePath,
						})}`,
					),
					{
						cache: "no-store",
						signal: AbortSignal.timeout(2_000),
					},
				);
				if (response.ok) {
					const state = (await response.json()) as {
						path?: unknown;
						sha256?: unknown;
					};
					if (
						state.path === current.document.sourcePath &&
						typeof state.sha256 === "string" &&
						/^[a-f0-9]{64}$/i.test(state.sha256)
					)
						sourceHash = state.sha256;
				}
			} catch {
				/* The build-time hash remains a safe fallback. */
			}
		}
		if (revision !== contextRevision.current) return;
		const body = composeStudioDocument(current.document);
		const metadata = JSON.stringify({
			id: current.document.id,
			sourcePath: current.document.sourcePath ?? null,
			sourceHash,
			kind: current.document.kind ?? "post",
			title: current.document.title,
		});
		const text = `[INKBLOOM_STUDIO_DOCUMENT_METADATA ${metadata}]\n\n${body}`;
		const signature = `${text}\u0000${current.selection ?? ""}`;
		if (contextSignature.current === signature) return;
		contextSignature.current = signature;
		frame.current?.contentWindow?.postMessage(
			{
				type: "inkbloom:librechat-context",
				files: [
					{
						name: "current-document.md",
						type: "text/markdown",
						text,
					},
					...(current.selection?.trim()
						? [
								{
									name: "current-selection.md",
									type: "text/markdown",
									text: current.selection,
								},
							]
						: []),
				],
			},
			target.origin,
		);
	}, [target]);
	const checkService = useCallback(
		async (signal?: AbortSignal, silent = false) => {
			const controller = signal ? null : new AbortController();
			const activeSignal =
				signal ?? controller?.signal ?? new AbortController().signal;
			const probeSignal = AbortSignal.any([
				activeSignal,
				AbortSignal.timeout(UI_PROBE_TIMEOUT_MS),
			]);
			if (!silent) {
				setService("checking");
				setChecking(true);
			}
			try {
				const authenticated = await ensureLibreChatSession(
					AbortSignal.any([
						activeSignal,
						AbortSignal.timeout(UI_PROBE_TIMEOUT_MS * 3),
					]),
				);
				if (activeSignal.aborted) return false;
				if (authenticated) {
					setService("ready");
					return true;
				}
				const result = await probeAiService(probeSignal);
				if (activeSignal.aborted) return false;
				setStartCommand(result.startCommand);
				if (!result.reachable) {
					if (!silent) setService("unreachable");
					return false;
				}
				if (!silent) setService("error");
				return false;
			} catch {
				if (activeSignal.aborted) return false;
				if (!silent) setService("error");
				return false;
			} finally {
				if (!activeSignal.aborted && !silent) setChecking(false);
			}
		},
		[],
	);
	useEffect(() => {
		if (!target) return;
		const controller = new AbortController();
		void checkService(controller.signal);
		return () => controller.abort();
	}, [checkService, target]);
	useEffect(() => {
		if (!target || service !== "ready") return;
		const slowTimer = window.setTimeout(() => setSlow(true), 12_000);
		const sendTheme = () => {
			frame.current?.contentWindow?.postMessage(
				collectLibreChatTheme(),
				target.origin,
			);
		};
		const receive = (event: MessageEvent) => {
			if (event.origin !== target.origin) return;
			if (event.source !== frame.current?.contentWindow) return;
			if (event.data?.type === "inkbloom:librechat-auth-required") {
				if (authRecoveries.current >= SESSION_RECOVERY_LIMIT) {
					setService("error");
					return;
				}
				authRecoveries.current += 1;
				setConnected(false);
				setSlow(false);
				void ensureLibreChatSession(
					AbortSignal.timeout(UI_PROBE_TIMEOUT_MS * 3),
				)
					.then((authenticated) => {
						if (authenticated) setReloadKey((value) => value + 1);
						else setService("error");
					})
					.catch(() => setService("error"));
				return;
			}
			if (event.data?.type === "inkbloom:librechat-ready") {
				setConnected(true);
				sendTheme();
				void sendContext();
				return;
			}
			if (event.data?.type === "inkbloom:librechat-context-ready") {
				contextSignature.current = "";
				setConnected(true);
				void sendContext();
				return;
			}
			if (event.data?.type === "inkbloom:librechat-route") {
				rememberLibreChatRoute(event.data.route);
				return;
			}
			if (event.data?.type === "inkbloom:librechat-theme-applied") {
				window.clearTimeout(slowTimer);
				setSlow(false);
				return;
			}
			if (
				event.data?.type === "inkbloom:librechat-theme-request" &&
				["light", "dark", "auto"].includes(event.data.theme)
			)
				setTheme(event.data.theme as LIGHT_DARK_MODE);
		};
		window.addEventListener("message", receive);
		window.addEventListener(THEME_CHANGE_EVENT, sendTheme);
		void window.document.fonts.ready.then(sendTheme);
		return () => {
			window.clearTimeout(slowTimer);
			window.removeEventListener("message", receive);
			window.removeEventListener(THEME_CHANGE_EVENT, sendTheme);
		};
	}, [sendContext, service, target]);
	useEffect(() => {
		if (!connected) return;
		// The ref-backed sender reads the latest snapshot; these props are the
		// render signals that schedule a new debounced context handoff.
		void document.id;
		void document.markdown;
		void document.frontmatter;
		void selection;
		const timer = window.setTimeout(() => void sendContext(), 220);
		return () => window.clearTimeout(timer);
	}, [connected, document, selection, sendContext]);
	useEffect(() => {
		const sourcePath = document.sourcePath;
		if (!target || service !== "ready" || !sourcePath || !onSourceChanged)
			return;
		let cancelled = false;
		let reading = false;
		const check = async () => {
			if (reading || cancelled) return;
			reading = true;
			try {
				const file = await lifecycleFile(sourcePath);
				if (
					!cancelled &&
					file.exists &&
					file.sha256 &&
					file.sha256 !== latest.current.document.sourceHash
				)
					onSourceChanged(file);
			} catch {
				/* Keep the editor stable while the local host is unavailable. */
			} finally {
				reading = false;
			}
		};
		const timer = window.setInterval(() => void check(), 2_000);
		return () => {
			cancelled = true;
			window.clearInterval(timer);
		};
	}, [document.sourcePath, onSourceChanged, service, target]);
	useEffect(() => {
		if (!target || (service !== "unreachable" && service !== "error")) return;
		const controller = new AbortController();
		const timer = window.setInterval(() => {
			void checkService(controller.signal, true);
		}, 3_000);
		return () => {
			controller.abort();
			window.clearInterval(timer);
		};
	}, [checkService, service, target]);
	const retryService = async () => {
		setConnected(false);
		setSlow(false);
		const reachable = await checkService();
		if (reachable) setReloadKey((value) => value + 1);
	};
	return (
		<div className="as-librechat-panel">
			{target && service === "ready" && (
				<iframe
					key={reloadKey}
					ref={frame}
					src={libreChatFrameUrl({
						base: target.url,
						route: entryRoute,
						reloadKey,
						embedded: true,
					})}
					title={label}
					allow="clipboard-read; clipboard-write; microphone; camera"
					onLoad={() => {
						contextSignature.current = "";
						for (const delay of [0, 160, 640, 1_600]) {
							window.setTimeout(() => {
								frame.current?.contentWindow?.postMessage(
									{ type: "inkbloom:librechat-host-ping" },
									target.origin,
								);
								frame.current?.contentWindow?.postMessage(
									collectLibreChatTheme(),
									target.origin,
								);
							}, delay);
						}
					}}
				/>
			)}
			{service !== "ready" && (
				<section
					className="as-librechat-service-state as-librechat-service-state--compact"
					data-testid="as-librechat-service-state"
					role="status"
					aria-live="polite"
				>
					<span className="as-librechat-service-icon" aria-hidden="true">
						<Icon name="ai" size={22} />
					</span>
					<div className="as-librechat-service-copy">
						<h2>
							{service === "checking" ? "正在连接 AI 侧栏…" : "AI 侧栏未启动"}
						</h2>
						<p>
							{service === "checking"
								? "正在检查本机 AI 服务。"
								: "编辑器和当前文稿都已保留，服务恢复后会自动连接。"}
						</p>
						<div className="as-librechat-service-command">
							<span>启动命令</span>
							<code>{startCommand}</code>
						</div>
					</div>
					<Button
						variant="secondary"
						disabled={checking}
						onClick={() => void retryService()}
					>
						{checking ? "检测中…" : "重新检测"}
					</Button>
				</section>
			)}
			{service === "ready" && slow && (
				<div className="as-librechat-status" role="status" aria-live="polite">
					<span>AI 侧栏尚未响应。</span>
					<button type="button" onClick={() => void retryService()}>
						重试
					</button>
				</div>
			)}
		</div>
	);
}
