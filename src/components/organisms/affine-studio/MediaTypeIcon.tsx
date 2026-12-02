import { CameraIcon, ImageIcon, MicrophoneIcon } from "@blocksuite/icons/rc";
import type { ReactElement } from "react";
import type { MediaInsertKind } from "./media-insert-types";

export default function MediaTypeIcon({
	kind,
	size = 17,
}: {
	kind: MediaInsertKind;
	size?: number;
}): ReactElement {
	if (kind === "video") return <CameraIcon width={size} height={size} />;
	if (kind === "audio") return <MicrophoneIcon width={size} height={size} />;
	return <ImageIcon width={size} height={size} />;
}
