import { useM } from "#/lib/locale";
import { RemoteMcpPanel } from "#/modules/mcp/web/components/remote-mcp-panel";
import { MQ_ENGINES, MQ_TOOLS } from "./tools";

export function MqMcpPanel() {
	const m = useM();
	return (
		<RemoteMcpPanel
			subtitle={m.mcp_mq_subtitle()}
			description={m.mcp_mq_desc()}
			endpointPath="/api/mq"
			serverName="dam-mq"
			engines={MQ_ENGINES}
			toolsByEngine={MQ_TOOLS}
		/>
	);
}
