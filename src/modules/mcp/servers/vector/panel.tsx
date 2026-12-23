import { useM } from "#/lib/locale";
import { RemoteMcpPanel } from "#/modules/mcp/web/components/remote-mcp-panel";
import { VECTOR_ENGINES, VECTOR_TOOLS } from "./tools";

export function VectorMcpPanel() {
	const m = useM();
	return (
		<RemoteMcpPanel
			subtitle={m.mcp_vector_subtitle()}
			description={m.mcp_vector_desc()}
			endpointPath="/api/vector"
			serverName="dam-vector"
			engines={VECTOR_ENGINES}
			toolsByEngine={VECTOR_TOOLS}
		/>
	);
}
