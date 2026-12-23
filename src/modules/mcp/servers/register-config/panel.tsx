import { useM } from "#/lib/locale";
import { RemoteMcpPanel } from "#/modules/mcp/web/components/remote-mcp-panel";
import { REGISTER_CONFIG_ENGINES, REGISTER_CONFIG_TOOLS } from "./tools";

export function RegisterConfigMcpPanel() {
	const m = useM();
	return (
		<RemoteMcpPanel
			subtitle={m.mcp_register_config_subtitle()}
			description={m.mcp_register_config_desc()}
			endpointPath="/api/register-config"
			serverName="dam-register-config"
			engines={REGISTER_CONFIG_ENGINES}
			toolsByEngine={REGISTER_CONFIG_TOOLS}
		/>
	);
}
