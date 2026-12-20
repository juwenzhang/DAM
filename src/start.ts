import { createStart } from "@tanstack/react-start";

/** 应用启动配置：当前无全局请求中间件，认证由 GitHub OAuth 路由与签名 Cookie 负责。 */
export const startInstance = createStart(() => ({}));
