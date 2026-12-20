import { useQuery } from "@tanstack/react-query";
import { getViewerFn } from "./functions";

/** 客户端读取当前访问者身份（是否登录 / 是否为站长） */
export function useViewer() {
	return useQuery({
		queryKey: ["viewer"],
		queryFn: () => getViewerFn(),
		staleTime: 60_000,
		refetchOnWindowFocus: false,
	});
}
