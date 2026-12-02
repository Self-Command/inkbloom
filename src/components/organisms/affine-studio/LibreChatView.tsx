import { Button, Icon } from "@components/molecules/affine/ui";
import { THEME_CHANGE_EVENT } from "@constants/constants";
import Key from "@i18n/i18nKey";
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
import { ensureLibreChatSession } from "./librechat-session";
import {
	collectLibreChatTheme,
	getLibreChatTarget,
	libreChatFrameUrl,
	readLibreChatRoute,
	rememberLibreChatRoute,
} from "./librechat-theme";
import { studioText as i18n } from "./studio-locale";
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

export default function LibreChatView(): ReactElement {
	const frame = useRef<HTMLIFrameElement>(null);
	const [target, setTarget] = useState<ReturnType<
		typeof getLibreChatTarget
	> | null>(null);
	const [entryRoute, setEntryRoute] = useState("/");
	const [service, setService] = useState<AiServiceState>("checking");
	const [checking, setChecking] = useState(true);
	const [startCommand, setStartCommand] = useState("pnpm studio:ai");
	const [connected, setConnected] = useState(false);
	const [slow, setSlow] = useState(false);
	const [reloadKey, setReloadKey] = useState(0);
	const authRecoveries = useRef(0);
	useEffect(() => {
		setTarget(getLibreChatTarget());
		setEntryRoute(readLibreChatRoute());
	}, []);
	useEffect(() => {
		if (reloadKey > 0) setEntryRoute(readLibreChatRoute());
	}, [reloadKey]);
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
				sendTheme();
				return;
			}
			if (event.data?.type === "inkbloom:librechat-route") {
				rememberLibreChatRoute(event.data.route);
				return;
			}
			if (event.data?.type === "inkbloom:librechat-theme-applied") {
				window.clearTimeout(slowTimer);
				setConnected(true);
				setSlow(false);
				return;
			}
			if (
				event.data?.type === "inkbloom:librechat-theme-request" &&
				["light", "dark", "auto"].includes(event.data.theme)
			)
				setTheme(event.data.theme as LIGHT_DARK_MODE);
		};
		const themeChanged = () => sendTheme();
		window.addEventListener("message", receive);
		window.addEventListener(THEME_CHANGE_EVENT, themeChanged);
		void document.fonts.ready.then(sendTheme);
		return () => {
			window.clearTimeout(slowTimer);
			window.removeEventListener("message", receive);
			window.removeEventListener(THEME_CHANGE_EVENT, themeChanged);
		};
	}, [service, target]);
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
		<section className="as-librechat-host" aria-label={i18n(Key.asAITitle)}>
			{target && service === "ready" && (
				<iframe
					key={reloadKey}
					ref={frame}
					src={libreChatFrameUrl({
						base: target.url,
						route: entryRoute,
						reloadKey,
					})}
					title={i18n(Key.asAITitle)}
					allow="clipboard-read; clipboard-write; microphone; camera"
					onLoad={() => {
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
					className="as-librechat-service-state"
					data-testid="as-librechat-service-state"
					role="status"
					aria-live="polite"
				>
					<span className="as-librechat-service-icon" aria-hidden="true">
						<Icon name="ai" size={26} />
					</span>
					<div className="as-librechat-service-copy">
						<h1>
							{service === "checking"
								? "正在连接 AI 工作区…"
								: service === "error"
									? "AI 状态检测失败"
									: "AI 工作区未启动"}
						</h1>
						<p>
							{service === "checking"
								? "正在检查本机 3080 服务。"
								: "当前页面会自动重试；也可先在仓库根目录启动本地服务。"}
						</p>
						<div className="as-librechat-service-command">
							<span>启动命令</span>
							<code>{startCommand}</code>
						</div>
						<small>
							服务仅监听本机；写作台不会自动启动进程，也不会暴露端口。
						</small>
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
			{service === "ready" && slow && !connected && (
				<div className="as-librechat-status" role="status" aria-live="polite">
					<span>AI 应用尚未响应。</span>
					<Button variant="secondary" onClick={() => void retryService()}>
						重新连接
					</Button>
				</div>
			)}
		</section>
	);
}
