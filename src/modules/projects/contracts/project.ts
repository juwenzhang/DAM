import type {
	ProjectStar,
	ProjectStatus,
} from "#/modules/projects/domain/project";

export type {
	ProjectSeed,
	ProjectStar,
	ProjectStatus,
} from "#/modules/projects/domain/project";

export interface ProjectAdminView {
	id: string;
	owner: string;
	repo: string;
	title: string;
	description: string;
	descriptionEn: string;
	detailMarkdown: string;
	detailMarkdownEn: string;
	coverImage: string;
	startDate: string;
	endDate: string | null;
	status: ProjectStatus;
	techStack: string[];
	techStackEn: string[];
	star: ProjectStar;
	featured: boolean;
	visible: boolean;
	sortOrder: number;
	createdAt: string;
	updatedAt: string;
}
