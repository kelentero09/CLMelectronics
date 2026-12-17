"use server";

import { unstable_rethrow } from "next/navigation";
import { revalidatePath, updateTag } from "next/cache";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/authz";
import { categorySchema, firstIssueMessage } from "@/lib/validators";
import { FIXED_CATEGORIES } from "@/lib/catalog";
import { baseSlug, pickUniqueSlug } from "@/lib/slug";

export type ActionResult = { ok: true; id?: string } | { ok: false; error: string };

function fail(error: unknown, fallback = "Something went wrong. Please try again."): ActionResult {
  console.error("[categories action]", error);
  return { ok: false, error: fallback };
}

function revalidateCatalog() {
  updateTag("catalog-facets");
  revalidatePath("/");
  revalidatePath("/products");
  revalidatePath("/categories");
  revalidatePath("/admin/categories");
}

function parseCategoryForm(form: FormData) {
  return {
    name: String(form.get("name") || "").trim(),
    // Placeholder so validation passes; the real slug is set by uniqueCategorySlug().
    slug: baseSlug(String(form.get("name") || ""), "category"),
    description: String(form.get("description") || "").trim() || null,
    image: String(form.get("image") || "").trim() || null,
    isActive: form.get("isActive") === "on",
    sortOrder: Number(form.get("sortOrder") || 0),
  };
}

/** Slug made from the category name; a number is added if it is already in use. */
async function uniqueCategorySlug(name: string, excludeId?: string): Promise<string> {
  const base = baseSlug(name, "category");
  const rows = await prisma.category.findMany({
    where: { slug: { startsWith: base }, ...(excludeId ? { id: { not: excludeId } } : {}) },
    select: { slug: true },
  });
  return pickUniqueSlug(base, rows.map((r) => r.slug));
}

export async function createCategory(form: FormData): Promise<ActionResult> {
  try {
    await requireAdmin();
    const parsed = categorySchema.safeParse(parseCategoryForm(form));
    if (!parsed.success) return { ok: false, error: firstIssueMessage(parsed.error) };
    const slug = await uniqueCategorySlug(parsed.data.name);
    const category = await prisma.category.create({ data: { ...parsed.data, slug } });
    revalidateCatalog();
    return { ok: true, id: category.id };
  } catch (e) {
    unstable_rethrow(e);
    return fail(e, "Could not create category. The name may already exist.");
  }
}

export async function updateCategory(id: string, form: FormData): Promise<ActionResult> {
  try {
    await requireAdmin();
    const parsed = categorySchema.safeParse(parseCategoryForm(form));
    if (!parsed.success) return { ok: false, error: firstIssueMessage(parsed.error) };
    const existing = await prisma.category.findUnique({ where: { id } });
    if (!existing) return { ok: false, error: "Category not found" };
    const coreSlugs: string[] = FIXED_CATEGORIES.map((c) => c.slug);
    // The slug follows the name, except for the core categories: their URLs are
    // linked from the site navigation, so they keep their slug when renamed.
    const slug =
      coreSlugs.includes(existing.slug) || parsed.data.name === existing.name
        ? existing.slug
        : await uniqueCategorySlug(parsed.data.name, id);
    await prisma.category.update({ where: { id }, data: { ...parsed.data, slug } });
    revalidateCatalog();
    return { ok: true, id };
  } catch (e) {
    unstable_rethrow(e);
    return fail(e, "Could not update category. The name may already exist.");
  }
}

export async function toggleCategoryActive(id: string, isActive: boolean): Promise<ActionResult> {
  try {
    await requireAdmin();
    await prisma.category.update({ where: { id }, data: { isActive } });
    revalidateCatalog();
    return { ok: true, id };
  } catch (e) {
    unstable_rethrow(e);
    return fail(e);
  }
}

export async function deleteCategory(id: string): Promise<ActionResult> {
  try {
    await requireAdmin();
    const count = await prisma.product.count({ where: { categoryId: id, deletedAt: null } });
    if (count > 0) {
      return {
        ok: false,
        error: `Cannot delete — ${count} product(s) still use this category. Deactivate it instead.`,
      };
    }
    await prisma.category.delete({ where: { id } });
    revalidateCatalog();
    return { ok: true, id };
  } catch (e) {
    unstable_rethrow(e);
    return fail(e);
  }
}
