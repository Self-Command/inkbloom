import {
	Button,
	Icon,
	IconButton,
	Input,
} from "@components/molecules/affine/ui";
import Key from "@i18n/i18nKey";
import {
	type AiConnection,
	clearAiConnection,
	getAiConnection,
	saveAiConnection,
} from "@utils/studio-ai";
import { type ReactElement, useState } from "react";
import { studioText as i18n } from "./studio-locale";
import "./ai-connection.css";

export interface AiConnectionPanelProps {
	onSaved?: (connection: AiConnection | null) => void;
	onClose?: () => void;
}

/** Credentials are delegated to studio-ai's session storage, never chat history. */
export function AiConnectionPanel({
	onSaved,
	onClose,
}: AiConnectionPanelProps): ReactElement {
	const [initial] = useState(() => {
		try {
			return getAiConnection();
		} catch {
			return null;
		}
	});
	const [baseURL, setBaseURL] = useState(
		initial?.baseURL ?? "https://api.openai.com/v1",
	);
	const [model, setModel] = useState(initial?.model ?? "");
	const [apiKey, setApiKey] = useState(initial?.apiKey ?? "");
	const [visible, setVisible] = useState(false);
	const [error, setError] = useState("");
	const [saved, setSaved] = useState(false);
	const [configured, setConfigured] = useState(Boolean(initial));
	const change = (setter: (value: string) => void) => (value: string) => {
		setter(value);
		setSaved(false);
		setError("");
	};
	const save = () => {
		try {
			const parsed = new URL(baseURL.trim());
			const localModel =
				parsed.protocol === "http:" &&
				["127.0.0.1", "localhost", "[::1]"].includes(parsed.hostname);
			if (
				!["https:", "http:"].includes(parsed.protocol) ||
				parsed.username ||
				parsed.password ||
				!model.trim() ||
				(!localModel && !apiKey.trim())
			) {
				setError(i18n(Key.asAIConnectionInvalid));
				return;
			}
			const connection = {
				baseURL: baseURL.trim().replace(/\/+$/, ""),
				model: model.trim(),
				apiKey: apiKey.trim(),
			};
			saveAiConnection(connection);
			setSaved(true);
			setConfigured(true);
			setError("");
			onSaved?.(connection);
		} catch (cause) {
			setError(
				cause instanceof Error
					? cause.message
					: i18n(Key.asAIConnectionInvalid),
			);
		}
	};
	return (
		<section
			className="as-ai-connection"
			aria-label={i18n(Key.asAIConnectionTitle)}
		>
			<header>
				<span>
					<Icon name="settings" size={18} />
					<strong>{i18n(Key.asAIConnectionTitle)}</strong>
				</span>
				{onClose && (
					<IconButton
						label={i18n(Key.asAIClose)}
						icon={<Icon name="close" size={17} />}
						onClick={onClose}
					/>
				)}
			</header>
			<p>{i18n(Key.asAIConnectionHelp)}</p>
			<div className="as-ai-field">
				<span>{i18n(Key.asAIBaseURL)}</span>
				<Input
					value={baseURL}
					onChange={change(setBaseURL)}
					label={i18n(Key.asAIBaseURL)}
					placeholder="https://api.openai.com/v1"
					autoComplete="off"
				/>
			</div>
			<div className="as-ai-field">
				<span>{i18n(Key.asAIModel)}</span>
				<Input
					value={model}
					onChange={change(setModel)}
					label={i18n(Key.asAIModel)}
					placeholder={i18n(Key.asAIModelPlaceholder)}
					autoComplete="off"
				/>
			</div>
			<div className="as-ai-field">
				<span>{i18n(Key.asAIKey)}</span>
				<div className="as-ai-key-row">
					<Input
						value={apiKey}
						onChange={change(setApiKey)}
						label={i18n(Key.asAIKey)}
						type={visible ? "text" : "password"}
						autoComplete="off"
						spellCheck={false}
					/>
					<IconButton
						label={i18n(visible ? Key.asAIHideKey : Key.asAIShowKey)}
						icon={<Icon name={visible ? "close" : "info"} size={17} />}
						onClick={() => setVisible(!visible)}
					/>
				</div>
			</div>
			<p className="as-ai-credential-note">
				<Icon name="info" size={15} />
				{i18n(Key.asAIKeyNotice)}
			</p>
			{error && (
				<p className="as-ai-error" role="alert">
					{error}
				</p>
			)}
			<footer>
				<span role="status">
					{saved
						? i18n(Key.asAIConnectionSaved)
						: configured
							? i18n(Key.asAIConfigured)
							: i18n(Key.asAINotConfigured)}
				</span>
				{configured && (
					<Button
						variant="plain"
						onClick={() => {
							clearAiConnection();
							setApiKey("");
							setSaved(false);
							setConfigured(false);
							onSaved?.(null);
						}}
					>
						{i18n(Key.clear)}
					</Button>
				)}
				<Button variant="primary" onClick={save}>
					{i18n(Key.asAISaveConnection)}
				</Button>
			</footer>
		</section>
	);
}

export default AiConnectionPanel;
