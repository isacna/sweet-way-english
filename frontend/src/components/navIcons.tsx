import {
  BookOpenCheck,
  ChartNoAxesColumnIncreasing,
  Dumbbell,
  FolderOpen,
  GraduationCap,
  LayoutGrid,
  MessageSquareText,
  PenLine,
  UserRound,
  UsersRound,
  type LucideIcon,
} from "lucide-react";

/** Ícones das navegações (aluno e professora). */
export const iconesNav: Record<string, LucideIcon> = {
  painel: LayoutGrid,
  curso: GraduationCap,
  praticar: Dumbbell,
  turmas: UsersRound,
  alunos: UserRound,
  feedbacks: MessageSquareText,
  materiais: FolderOpen,
  conteudo: BookOpenCheck,
  redacoes: PenLine,
  progresso: ChartNoAxesColumnIncreasing,
};
