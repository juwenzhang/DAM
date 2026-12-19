import { useRouterState } from "@tanstack/react-router";
import { useMemo } from "react";
import * as messagesModule from "#/paraglide/messages";
import { extractLocaleFromUrl, getLocale } from "#/paraglide/runtime";

export type Messages = typeof messagesModule.m;

/**
 * 订阅当前 URL 对应的 locale。
 * 客户端切换语言时不会刷新整页，组件通过这个 Hook 在 publicHref 变化后重新渲染。
 */
export function useLocale() {
	return useRouterState({
		select: (state) =>
			extractLocaleFromUrl(state.location.publicHref) ?? getLocale(),
	});
}

/**
 * 返回绑定当前 locale 的消息对象。
 * Paraglide 的 m.*() 从全局 URL / 请求上下文读取语言，React Compiler 无法感知这个隐式依赖；
 * 每次 locale 变化返回新引用，让编译器知道依赖变了，从而重新计算文案。
 */
export function useM(): Messages {
	// React Compiler 会把跨渲染稳定的消息对象提升为常量，导致单页切换语言时文案不更新
	"use no memo";
	const locale = useLocale();
	const localized = useMemo(
		() => ({ locale, messages: { ...messagesModule.m } }),
		[locale],
	);
	// 通过带 locale 的对象包装，确保引用只在语言变化时更新
	return localized.messages;
}
