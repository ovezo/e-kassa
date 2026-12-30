"use client";

import { AdminFormModal } from "@/components/admin/AdminFormModal";
import { CatalogProductCard } from "@/components/admin/CatalogProductCard";
import {
  formatProductRecipeMeta,
  type ProductRecipeLineSummary,
} from "@/lib/catalog/recipe-summary";
import type { StockUnit } from "@prisma/client";
import { ProductImageFileInput } from "@/components/admin/ProductImageFileInput";
import {
  ProductRecipeEditor,
  loadProductRecipe,
  saveProductRecipe,
  type RecipeLineDraft,
} from "@/components/admin/ProductRecipeEditor";
import { PageHeader } from "@/components/PageHeader";
import {
  DndContext,
  type DragEndEvent,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode, type SVGProps } from "react";
import { unikassaInvoke } from "@/lib/electron-api";
import { formatTmt } from "@/lib/format-money";
import { IS_CLOUD_PANEL } from "@/lib/cloud-panel";
import { productImageDisplayUrl } from "@/lib/product-image-url";
import { useTranslations } from "@/lib/i18n/LocaleProvider";
import { readSession } from "@/lib/session";

type Tab = "categories" | "products" | "tables";

const btn =
  "min-h-[44px] min-w-[44px] touch-manipulation rounded-xl border border-stone-300 bg-white px-4 py-2 text-base text-stone-800 hover:bg-stone-50 disabled:opacity-50";
const btnPrimary =
  "min-h-[44px] touch-manipulation rounded-xl bg-stone-900 px-4 py-2 text-base font-medium text-white hover:bg-stone-800 disabled:opacity-50";
const input =
  "mt-1 w-full min-h-[48px] touch-manipulation rounded-xl border border-stone-300 px-4 py-3 text-base outline-none focus:ring-2 focus:ring-stone-400";
const tabBtn =
  "min-h-[48px] touch-manipulation rounded-xl px-5 py-3 text-base font-medium max-sm:px-3";

const MAX_PRODUCT_IMAGE_BYTES = 2 * 1024 * 1024;

function uint8ToBase64(bytes: Uint8Array): string {
  let s = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    s += String.fromCharCode(...bytes.subarray(i, Math.min(i + chunk, bytes.length)));
  }
  return btoa(s);
}

async function readImageFileForUpload(
  file: File,
): Promise<
  | { ok: true; imageBase64: string; imageMimeType: "image/jpeg" | "image/png" | "image/webp" | "image/gif" }
  | { ok: false; /** Translation key. */ error: string }
> {
  const allowed = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
  if (!allowed.includes(file.type as (typeof allowed)[number])) {
    return { ok: false, error: "admin.catalog.errImageType" };
  }
  if (file.size > MAX_PRODUCT_IMAGE_BYTES) {
    return { ok: false, error: "admin.catalog.errImageSize" };
  }
  const buf = await file.arrayBuffer();
  if (buf.byteLength > MAX_PRODUCT_IMAGE_BYTES) {
    return { ok: false, error: "admin.catalog.errImageSize" };
  }
  const mime = file.type as (typeof allowed)[number];
  return { ok: true, imageBase64: uint8ToBase64(new Uint8Array(buf)), imageMimeType: mime };
}

type CategoryRow = {
  id: string;
  name: string;
  sortOrder: number;
  active: boolean;
  _count: { products: number };
};

type ProductRow = {
  id: string;
  name: string;
  priceTmt: number;
  categoryId: string;
  active: boolean;
  sortOrder: number;
  imageUrl: string | null;
  category: { name: string };
  _count?: { recipeLines: number };
  recipeLines?: ProductRecipeLineSummary[];
};

type TableRow = {
  id: string;
  label: string;
  sortOrder: number;
  active: boolean;
  _count: { orders: number };
};

function DragHandleIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="currentColor"
      className="h-6 w-6"
      aria-hidden
      {...props}
    >
      <circle cx="7" cy="5" r="1.4" />
      <circle cx="13" cy="5" r="1.4" />
      <circle cx="7" cy="10" r="1.4" />
      <circle cx="13" cy="10" r="1.4" />
      <circle cx="7" cy="15" r="1.4" />
      <circle cx="13" cy="15" r="1.4" />
    </svg>
  );
}

function PencilIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      {...props}
    >
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 013 3L7 19l-4 1 1-4L16.5 3.5z" />
    </svg>
  );
}

function TrashIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      aria-hidden
      {...props}
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
      />
    </svg>
  );
}

const productIconBtn =
  "inline-flex min-h-[40px] min-w-[40px] touch-manipulation items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-800 disabled:opacity-50";

function SortableGridItem({ id, children }: { id: string; children: ReactNode }) {
  const t = useTranslations();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };
  return (
    <li ref={setNodeRef} style={style} className={`flex h-full min-h-0 ${isDragging ? "z-20" : ""}`}>
      <div
        className={`relative flex h-full min-h-[120px] w-full flex-col rounded-2xl border border-stone-200 bg-white shadow-sm ${
          isDragging ? "border-amber-300 bg-amber-50 shadow-md" : ""
        }`}
      >
        <button
          type="button"
          className="absolute left-2 top-2 z-10 inline-flex cursor-grab touch-none rounded-lg p-1 text-stone-400 hover:bg-stone-100 active:cursor-grabbing active:bg-stone-200 active:text-stone-600"
          {...attributes}
          {...listeners}
          aria-label={t("admin.catalog.drag")}
        >
          <DragHandleIcon className="h-5 w-5" />
        </button>
        {children}
      </div>
    </li>
  );
}

function GridCardActions({
  busy,
  onEdit,
  onDelete,
}: {
  busy: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations();
  return (
    <div className="flex shrink-0 justify-center gap-2 border-t border-stone-100 px-2 py-2 sm:px-3">
      <button type="button" className={`${btn} max-sm:flex-1 max-sm:px-1`} disabled={busy} onClick={onEdit}>
        {t("common.edit")}
      </button>
      <button
        type="button"
        className={`${btn} border-red-200 text-red-800 max-sm:flex-1 max-sm:px-1`}
        disabled={busy}
        onClick={onDelete}
      >
        {t("common.delete")}
      </button>
    </div>
  );
}

type CategoryEditForm = { id: string; name: string; active: boolean };
type ProductEditForm = {
  id: string;
  name: string;
  priceTmt: number;
  categoryId: string;
  active: boolean;
  imageUrl: string | null;
  pendingImageBase64: string | null;
  pendingImageMime: "image/jpeg" | "image/png" | "image/webp" | "image/gif" | null;
  pendingFileName: string | null;
  clearImage: boolean;
};
type TableEditForm = { id: string; label: string; active: boolean };

function InactiveBadge() {
  const t = useTranslations();
  return (
    <span className="ml-2 rounded-full bg-stone-200 px-2 py-0.5 text-xs font-medium text-stone-600">
      {t("admin.catalog.inactive")}
    </span>
  );
}

function ProductCardActions({
  busy,
  dragAttributes,
  dragListeners,
  onEdit,
  onDelete,
}: {
  busy: boolean;
  dragAttributes: ReturnType<typeof useSortable>["attributes"];
  dragListeners: ReturnType<typeof useSortable>["listeners"];
  onEdit: () => void;
  onDelete: () => void;
}) {
  const t = useTranslations();
  return (
    <div className="flex shrink-0 items-center justify-between border-t border-stone-100 px-2 py-1">
      <button
        type="button"
        className="inline-flex cursor-grab touch-none p-1 text-stone-400 hover:text-stone-600 active:cursor-grabbing"
        {...dragAttributes}
        {...dragListeners}
        aria-label={t("admin.catalog.drag")}
      >
        <DragHandleIcon className="h-5 w-5" />
      </button>
      <div className="flex items-center">
        <button
          type="button"
          className={productIconBtn}
          disabled={busy}
          onClick={onEdit}
          aria-label={t("common.edit")}
        >
          <PencilIcon className="h-5 w-5" />
        </button>
        <button
          type="button"
          className={`${productIconBtn} text-red-600 hover:bg-red-50 hover:text-red-700`}
          disabled={busy}
          onClick={onDelete}
          aria-label={t("common.delete")}
        >
          <TrashIcon className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}

function SortableProductItem({
  id,
  children,
  busy,
  onEdit,
  onDelete,
}: {
  id: string;
  children: ReactNode;
  busy: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };
  return (
    <li ref={setNodeRef} style={style} className={`flex h-full min-h-0 w-full min-w-0 ${isDragging ? "z-20" : ""}`}>
      <div
        className={`flex w-full flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm ${
          isDragging ? "border-amber-300 bg-amber-50 shadow-md" : ""
        }`}
      >
        {children}
        <ProductCardActions
          busy={busy}
          dragAttributes={attributes}
          dragListeners={listeners}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      </div>
    </li>
  );
}

const catalogCategoryTabBtn =
  "shrink-0 touch-manipulation rounded-xl border px-4 py-2.5 text-base font-semibold transition active:scale-[0.99]";

function CatalogProductGrid({
  categoryId,
  productList,
  busy,
  onStartEdit,
  onReorder,
  onDelete,
}: {
  categoryId: string;
  productList: ProductRow[];
  busy: boolean;
  onStartEdit: (p: ProductRow) => void;
  onReorder: (categoryId: string, orderedIds: string[]) => void;
  onDelete: (id: string) => void;
}) {
  const t = useTranslations();

  function stockUnitLabel(unit: StockUnit): string {
    return t(`admin.stock.unit.${unit}`);
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 180, tolerance: 6 },
    }),
  );

  function handleDragEnd(e: DragEndEvent) {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const oldIndex = productList.findIndex((p) => p.id === active.id);
    const newIndex = productList.findIndex((p) => p.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    const orderedIds = arrayMove(
      productList.map((p) => p.id),
      oldIndex,
      newIndex,
    );
    onReorder(categoryId, orderedIds);
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={productList.map((p) => p.id)} strategy={rectSortingStrategy}>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
          {productList.map((p) => (
            <SortableProductItem
              key={p.id}
              id={p.id}
              busy={busy}
              onEdit={() => onStartEdit(p)}
              onDelete={() => onDelete(p.id)}
            >
              <CatalogProductCard
                embedded
                name={
                  <>
                    {p.name}
                    {!p.active ? <InactiveBadge /> : null}
                  </>
                }
                priceTmt={p.priceTmt}
                imageUrl={p.imageUrl}
                meta={
                  <span className="text-xs leading-snug text-stone-400">
                    {formatProductRecipeMeta(
                      p.recipeLines,
                      stockUnitLabel,
                      t("admin.catalog.recipeNoBadge"),
                    )}
                  </span>
                }
              />
            </SortableProductItem>
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  );
}

export function CatalogAdmin() {
  const t = useTranslations();
  const actorId = readSession()?.id;
  const [tab, setTab] = useState<Tab>("categories");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [catForm, setCatForm] = useState({ name: "" });

  const [products, setProducts] = useState<ProductRow[]>([]);
  const [prodForm, setProdForm] = useState({
    name: "",
    priceTmt: 0,
    categoryId: "",
  });
  const [createProductImage, setCreateProductImage] = useState<{
    imageBase64: string;
    imageMimeType: "image/jpeg" | "image/png" | "image/webp" | "image/gif";
    fileName: string;
  } | null>(null);

  const [tables, setTables] = useState<TableRow[]>([]);
  const [tableForm, setTableForm] = useState({ label: "" });

  const [editCategory, setEditCategory] = useState<CategoryEditForm | null>(null);
  const [editProduct, setEditProduct] = useState<ProductEditForm | null>(null);
  const [editRecipeLines, setEditRecipeLines] = useState<RecipeLineDraft[]>([]);
  const [createRecipeLines, setCreateRecipeLines] = useState<RecipeLineDraft[]>([]);
  const [editTable, setEditTable] = useState<TableEditForm | null>(null);

  const [categoryModal, setCategoryModal] = useState<"create" | "edit" | null>(null);
  const [productModal, setProductModal] = useState<"create" | "edit" | null>(null);
  const [tableModal, setTableModal] = useState<"create" | "edit" | null>(null);
  const [activeProductCategoryId, setActiveProductCategoryId] = useState<string | null>(null);

  function clearEdits() {
    setEditCategory(null);
    setEditProduct(null);
    setEditRecipeLines([]);
    setEditTable(null);
    setCreateProductImage(null);
    setCategoryModal(null);
    setProductModal(null);
    setTableModal(null);
  }

  function openCategoryCreate() {
    setCatForm({ name: "" });
    setCategoryModal("create");
  }

  function openCategoryEdit(c: CategoryRow) {
    setEditCategory({ id: c.id, name: c.name, active: c.active });
    setCategoryModal("edit");
  }

  function openProductCreate() {
    setProdForm({
      name: "",
      priceTmt: 0,
      categoryId: activeProductCategoryId ?? categories[0]?.id ?? "",
    });
    setCreateProductImage(null);
    setCreateRecipeLines([]);
    setProductModal("create");
  }

  function openProductEdit(p: ProductRow) {
    setEditProduct({
      id: p.id,
      name: p.name,
      priceTmt: p.priceTmt,
      categoryId: p.categoryId,
      active: p.active,
      imageUrl: p.imageUrl ?? null,
      pendingImageBase64: null,
      pendingImageMime: null,
      pendingFileName: null,
      clearImage: false,
    });
    void loadProductRecipe(p.id).then(setEditRecipeLines);
    setProductModal("edit");
  }

  function openTableCreate() {
    setTableForm({ label: "" });
    setTableModal("create");
  }

  function openTableEdit(t: TableRow) {
    setEditTable({ id: t.id, label: t.label, active: t.active });
    setTableModal("edit");
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 180, tolerance: 6 },
    }),
  );

  const productsByCategory = useMemo(() => {
    const m = new Map<string, ProductRow[]>();
    for (const p of products) {
      const list = m.get(p.categoryId) ?? [];
      list.push(p);
      m.set(p.categoryId, list);
    }
    for (const list of m.values()) {
      list.sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
    }
    return m;
  }, [products]);

  const categoriesSorted = useMemo(
    () => [...categories].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)),
    [categories],
  );

  const categoriesWithProducts = useMemo(
    () => categoriesSorted.filter((c) => (productsByCategory.get(c.id)?.length ?? 0) > 0),
    [categoriesSorted, productsByCategory],
  );

  useEffect(() => {
    if (tab !== "products") return;
    if (categoriesWithProducts.length === 0) {
      setActiveProductCategoryId(null);
      return;
    }
    setActiveProductCategoryId((prev) =>
      prev && categoriesWithProducts.some((c) => c.id === prev)
        ? prev
        : categoriesWithProducts[0].id,
    );
  }, [tab, categoriesWithProducts]);

  const loadCategories = useCallback(async () => {
    const list = await unikassaInvoke<CategoryRow[]>("categories.list");
    setCategories(list);
  }, []);

  const loadProducts = useCallback(async () => {
    const list = await unikassaInvoke<ProductRow[]>("products.list", { includeRecipe: true });
    setProducts(list);
  }, []);

  const loadTables = useCallback(async () => {
    const list = await unikassaInvoke<TableRow[]>("tables.list");
    setTables(list);
  }, []);

  const refresh = useCallback(async () => {
    setError(null);
    try {
      if (tab === "categories") await loadCategories();
      if (tab === "products") {
        await loadCategories();
        await loadProducts();
      }
      if (tab === "tables") await loadTables();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Load failed");
    }
  }, [tab, loadCategories, loadProducts, loadTables]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function persistCategoryOrder(orderedIds: string[]) {
    const res = await unikassaInvoke<{ ok: boolean; error?: string }>("categories.reorder", {
      orderedIds,
      actorUserId: actorId,
    });
    if (!res.ok) throw new Error(res.error ?? "Reorder failed");
  }

  async function persistTableOrder(orderedIds: string[]) {
    const res = await unikassaInvoke<{ ok: boolean; error?: string }>("tables.reorder", {
      orderedIds,
      actorUserId: actorId,
    });
    if (!res.ok) throw new Error(res.error ?? "Reorder failed");
  }

  async function persistProductOrder(categoryId: string, orderedIds: string[]) {
    const res = await unikassaInvoke<{ ok: boolean; error?: string }>("products.reorder", {
      categoryId,
      orderedIds,
      actorUserId: actorId,
    });
    if (!res.ok) throw new Error(res.error ?? "Reorder failed");
  }

  function applyProductOrder(categoryId: string, orderedIds: string[]) {
    const orderMap = new Map(orderedIds.map((id, index) => [id, index]));
    setProducts((prev) =>
      prev.map((p) => {
        if (p.categoryId !== categoryId) return p;
        const sortOrder = orderMap.get(p.id);
        return sortOrder !== undefined ? { ...p, sortOrder } : p;
      }),
    );
  }

  async function onCategoriesDragEnd(e: DragEndEvent) {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const oldIndex = categories.findIndex((c) => c.id === active.id);
    const newIndex = categories.findIndex((c) => c.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    const next = arrayMove(categories, oldIndex, newIndex);
    setCategories(next);
    setBusy(true);
    try {
      await persistCategoryOrder(next.map((c) => c.id));
      await loadCategories();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reorder failed");
      await loadCategories();
    } finally {
      setBusy(false);
    }
  }

  async function onTablesDragEnd(e: DragEndEvent) {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const oldIndex = tables.findIndex((t) => t.id === active.id);
    const newIndex = tables.findIndex((t) => t.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    const next = arrayMove(tables, oldIndex, newIndex);
    setTables(next);
    setBusy(true);
    try {
      await persistTableOrder(next.map((t) => t.id));
      await loadTables();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reorder failed");
      await loadTables();
    } finally {
      setBusy(false);
    }
  }

  async function addCategory(ev: FormEvent) {
    ev.preventDefault();
    setBusy(true);
    try {
      const res = await unikassaInvoke<{ ok: boolean; error?: string }>("categories.create", {
        name: catForm.name,
        actorUserId: actorId,
      });
      if (!res.ok) setError(res.error ?? "Failed");
      else {
        setCatForm({ name: "" });
        setCategoryModal(null);
        await loadCategories();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function deleteCategory(id: string) {
    if (!confirm(t("admin.catalog.confirmDeleteCategory"))) return;
    setBusy(true);
    try {
      const res = await unikassaInvoke<{ ok: boolean; error?: string }>("categories.delete", {
        id,
        actorUserId: actorId,
      });
      if (!res.ok) setError(res.error ?? "Failed");
      else {
        if (editCategory?.id === id) setEditCategory(null);
        await loadCategories();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function saveCategoryEdit() {
    if (!editCategory?.name.trim()) {
      setError(t("admin.catalog.errCategoryName"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await unikassaInvoke<{ ok: boolean; error?: string }>("categories.update", {
        id: editCategory.id,
        name: editCategory.name.trim(),
        active: editCategory.active,
        actorUserId: actorId,
      });
      if (!res.ok) setError(res.error ?? "Failed");
      else {
        setEditCategory(null);
        setCategoryModal(null);
        await loadCategories();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function addProduct(ev: FormEvent) {
    ev.preventDefault();
    setBusy(true);
    try {
      const res = await unikassaInvoke<{
        ok: boolean;
        product?: { id: string };
        error?: string;
      }>("products.create", {
        name: prodForm.name,
        priceTmt: prodForm.priceTmt,
        categoryId: prodForm.categoryId,
        actorUserId: actorId,
        ...(createProductImage ?? {}),
      });
      if (!res.ok) setError(res.error ?? "Failed");
      else {
        if (res.product?.id && createRecipeLines.length > 0) {
          const recipeRes = await saveProductRecipe(res.product.id, createRecipeLines, actorId);
          if (!recipeRes.ok) setError(recipeRes.error ?? "Product saved but recipe failed");
        }
        setProdForm({ name: "", priceTmt: 0, categoryId: "" });
        setCreateProductImage(null);
        setCreateRecipeLines([]);
        setProductModal(null);
        await loadProducts();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function deleteProduct(id: string) {
    if (!confirm(t("admin.catalog.confirmDeleteProduct"))) return;
    setBusy(true);
    try {
      const res = await unikassaInvoke<{ ok: boolean; error?: string }>("products.delete", {
        id,
        actorUserId: actorId,
      });
      if (!res.ok) setError(res.error ?? "Failed");
      else {
        if (editProduct?.id === id) setEditProduct(null);
        await loadProducts();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function saveProductEdit() {
    if (!editProduct?.name.trim()) {
      setError(t("admin.catalog.errProductName"));
      return;
    }
    if (!editProduct.categoryId) {
      setError(t("admin.catalog.errCategory"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await unikassaInvoke<{ ok: boolean; error?: string }>("products.update", {
        id: editProduct.id,
        name: editProduct.name.trim(),
        priceTmt: editProduct.priceTmt,
        categoryId: editProduct.categoryId,
        active: editProduct.active,
        actorUserId: actorId,
        ...(editProduct.pendingImageBase64 && editProduct.pendingImageMime
          ? {
              imageBase64: editProduct.pendingImageBase64,
              imageMimeType: editProduct.pendingImageMime,
            }
          : {}),
        ...(editProduct.clearImage ? { clearImage: true } : {}),
      });
      if (!res.ok) setError(res.error ?? "Failed");
      else {
        const recipeRes = await saveProductRecipe(editProduct.id, editRecipeLines, actorId);
        if (!recipeRes.ok) {
          setError(recipeRes.error ?? "Product saved but recipe failed");
        } else {
          setEditProduct(null);
          setEditRecipeLines([]);
          setProductModal(null);
        }
        await loadProducts();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function addTable(ev: FormEvent) {
    ev.preventDefault();
    setBusy(true);
    try {
      const res = await unikassaInvoke<{ ok: boolean; error?: string }>("tables.create", {
        label: tableForm.label,
        actorUserId: actorId,
      });
      if (!res.ok) setError(res.error ?? "Failed");
      else {
        setTableForm({ label: "" });
        setTableModal(null);
        await loadTables();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function deleteTable(id: string) {
    if (!confirm(t("admin.catalog.confirmDeleteTable"))) return;
    setBusy(true);
    try {
      const res = await unikassaInvoke<{ ok: boolean; error?: string }>("tables.delete", {
        id,
        actorUserId: actorId,
      });
      if (!res.ok) setError(res.error ?? "Failed");
      else {
        if (editTable?.id === id) setEditTable(null);
        await loadTables();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function saveTableEdit() {
    if (!editTable?.label.trim()) {
      setError(t("admin.catalog.errTableLabel"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await unikassaInvoke<{ ok: boolean; error?: string }>("tables.update", {
        id: editTable.id,
        label: editTable.label.trim(),
        active: editTable.active,
        actorUserId: actorId,
      });
      if (!res.ok) setError(res.error ?? "Failed");
      else {
        setEditTable(null);
        setTableModal(null);
        await loadTables();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: "categories", label: t("admin.catalog.categories") },
    { id: "products", label: t("admin.catalog.products") },
    { id: "tables", label: t("admin.catalog.tables") },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title={t("admin.catalog.title")} backHref="/admin/dashboard" />

      {error ? (
        <p className="rounded-xl bg-red-50 px-4 py-3 text-base text-red-800">{error}</p>
      ) : null}

      <div className="flex flex-wrap gap-2 border-b border-stone-200 pb-3">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            className={
              tab === t.id
                ? `${tabBtn} bg-amber-100 text-amber-950`
                : `${tabBtn} text-stone-600 hover:bg-stone-100`
            }
            onClick={() => {
              setTab(t.id);
              setError(null);
              clearEdits();
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "categories" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-stone-500">{t("admin.catalog.hintCategories")}</p>
            <button type="button" className={btnPrimary} disabled={busy} onClick={openCategoryCreate}>
              {t("admin.catalog.addCategory")}
            </button>
          </div>
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(e) => void onCategoriesDragEnd(e)}>
            <SortableContext items={categories.map((c) => c.id)} strategy={rectSortingStrategy}>
              <ul className="grid auto-rows-fr grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {categories.map((c) => (
                  <SortableGridItem key={c.id} id={c.id}>
                    <div className="flex min-h-[120px] flex-1 flex-col pt-8">
                      <div className="flex flex-1 flex-col items-center justify-center gap-1 px-3 pb-2 text-center">
                        <span className="text-lg font-semibold text-stone-900">
                          {c.name}
                          {!c.active ? <InactiveBadge /> : null}
                        </span>
                        <span className="text-sm text-stone-500">{t("admin.catalog.productCount", { count: String(c._count.products) })}</span>
                      </div>
                      <GridCardActions
                        busy={busy}
                        onEdit={() => openCategoryEdit(c)}
                        onDelete={() => void deleteCategory(c.id)}
                      />
                    </div>
                  </SortableGridItem>
                ))}
              </ul>
            </SortableContext>
          </DndContext>
        </div>
      ) : null}

      {tab === "products" ? (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 border-b border-stone-200 pb-3 sm:flex-row sm:flex-wrap sm:items-center">
            {categoriesWithProducts.length > 0 ? (
              <div className="min-w-0 flex-1 overflow-x-auto overscroll-x-contain">
                <div className="flex w-max gap-1.5 pr-1">
                  {categoriesWithProducts.map((cat) => {
                    const active = cat.id === activeProductCategoryId;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        className={
                          active
                            ? `${catalogCategoryTabBtn} border-stone-900 bg-stone-900 text-white shadow-sm`
                            : `${catalogCategoryTabBtn} border-stone-200 bg-white text-stone-800 hover:border-amber-300 hover:bg-amber-50/60`
                        }
                        onClick={() => setActiveProductCategoryId(cat.id)}
                      >
                        {cat.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <p className="flex-1 text-base text-stone-500">{t("admin.catalog.noProducts")}</p>
            )}
            <button
              type="button"
              className={`${btnPrimary} shrink-0`}
              disabled={busy}
              onClick={openProductCreate}
            >
              {t("admin.catalog.addProduct")}
            </button>
          </div>
          {activeProductCategoryId ? (
            <CatalogProductGrid
              categoryId={activeProductCategoryId}
              productList={productsByCategory.get(activeProductCategoryId) ?? []}
              busy={busy}
              onStartEdit={openProductEdit}
              onReorder={(categoryId, orderedIds) => {
                applyProductOrder(categoryId, orderedIds);
                setBusy(true);
                void persistProductOrder(categoryId, orderedIds)
                  .catch((err) => {
                    setError(err instanceof Error ? err.message : "Reorder failed");
                    void loadProducts();
                  })
                  .finally(() => setBusy(false));
              }}
              onDelete={(id) => void deleteProduct(id)}
            />
          ) : null}
        </div>
      ) : null}

      {tab === "tables" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-stone-500">{t("admin.catalog.hintTables")}</p>
            <button type="button" className={btnPrimary} disabled={busy} onClick={openTableCreate}>
              {t("admin.catalog.addTable")}
            </button>
          </div>
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(e) => void onTablesDragEnd(e)}>
            <SortableContext items={tables.map((t) => t.id)} strategy={rectSortingStrategy}>
              <ul className="grid auto-rows-fr grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {tables.map((tbl) => (
                  <SortableGridItem key={tbl.id} id={tbl.id}>
                    <div className="flex min-h-[120px] flex-1 flex-col pt-8">
                      <div className="flex flex-1 flex-col items-center justify-center gap-1 px-3 pb-2 text-center">
                        <span className="text-lg font-semibold text-stone-900">
                          {tbl.label}
                          {!tbl.active ? <InactiveBadge /> : null}
                        </span>
                        <span className="text-sm text-stone-500">{t("admin.catalog.openOrders", { count: String(tbl._count.orders) })}</span>
                      </div>
                      <GridCardActions
                        busy={busy}
                        onEdit={() => openTableEdit(tbl)}
                        onDelete={() => void deleteTable(tbl.id)}
                      />
                    </div>
                  </SortableGridItem>
                ))}
              </ul>
            </SortableContext>
          </DndContext>
        </div>
      ) : null}

      <AdminFormModal
        open={categoryModal === "create"}
        title={t("admin.catalog.addCategory")}
        busy={busy}
        submitLabel={t("admin.catalog.addCategory")}
        onClose={() => setCategoryModal(null)}
        onSubmit={(e) => void addCategory(e)}
      >
        <div>
          <label className="text-sm font-medium text-stone-600">{t("admin.catalog.name")}</label>
          <input
            className={input}
            value={catForm.name}
            onChange={(e) => setCatForm((c) => ({ ...c, name: e.target.value }))}
            required
            autoFocus
          />
        </div>
      </AdminFormModal>

      <AdminFormModal
        open={categoryModal === "edit" && editCategory != null}
        title={t("admin.catalog.editCategory")}
        busy={busy}
        submitLabel={t("common.save")}
        onClose={() => {
          setCategoryModal(null);
          setEditCategory(null);
        }}
        onSubmit={(e) => {
          e.preventDefault();
          void saveCategoryEdit();
        }}
      >
        {editCategory ? (
          <>
            <div>
              <label className="text-sm font-medium text-stone-600">{t("admin.catalog.name")}</label>
              <input
                className={input}
                value={editCategory.name}
                onChange={(e) =>
                  setEditCategory((x) => (x ? { ...x, name: e.target.value } : x))
                }
                required
                autoFocus
              />
            </div>
            <label className="flex min-h-[48px] cursor-pointer items-center gap-2 text-sm text-stone-700">
              <input
                type="checkbox"
                className="h-5 w-5 rounded border-stone-300"
                checked={editCategory.active}
                onChange={(e) =>
                  setEditCategory((x) => (x ? { ...x, active: e.target.checked } : x))
                }
              />
              {t("admin.catalog.active")}
            </label>
          </>
        ) : null}
      </AdminFormModal>

      <AdminFormModal
        open={productModal === "create"}
        title={t("admin.catalog.addProduct")}
        wide
        busy={busy}
        submitLabel={t("admin.catalog.addProduct")}
        onClose={() => {
          setProductModal(null);
          setCreateProductImage(null);
          setCreateRecipeLines([]);
        }}
        onSubmit={(e) => void addProduct(e)}
      >
        <div>
          <label className="text-sm font-medium text-stone-600">{t("admin.catalog.name")}</label>
          <input
            className={input}
            value={prodForm.name}
            onChange={(e) => setProdForm((p) => ({ ...p, name: e.target.value }))}
            required
            autoFocus
          />
        </div>
        <div>
          <label className="text-sm font-medium text-stone-600">{t("admin.catalog.price")}</label>
          <input
            type="number"
            step="0.01"
            min={0}
            className={input}
            value={prodForm.priceTmt || ""}
            onChange={(e) =>
              setProdForm((p) => ({
                ...p,
                priceTmt: Number(e.target.value) || 0,
              }))
            }
            required
          />
        </div>
        <div>
          <label className="text-sm font-medium text-stone-600">{t("admin.catalog.category")}</label>
          <select
            className={input}
            value={prodForm.categoryId}
            onChange={(e) => setProdForm((p) => ({ ...p, categoryId: e.target.value }))}
            required
          >
            <option value="">{t("admin.catalog.select")}</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className={IS_CLOUD_PANEL ? "hidden" : undefined}>
          <label className="text-sm font-medium text-stone-600">{t("admin.catalog.photo")}</label>
          {createProductImage ? (
            <p className="mt-1 text-sm text-amber-900">{t("admin.catalog.photoSelected")}</p>
          ) : null}
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <ProductImageFileInput
              disabled={busy}
              selectedFileName={createProductImage?.fileName ?? null}
              onSelect={(f) => {
                void readImageFileForUpload(f).then((r) => {
                  if (!r.ok) {
                    setError(t(r.error));
                    return;
                  }
                  setCreateProductImage({
                    imageBase64: r.imageBase64,
                    imageMimeType: r.imageMimeType,
                    fileName: f.name,
                  });
                });
              }}
            />
            {createProductImage ? (
              <button
                type="button"
                className={btn}
                disabled={busy}
                onClick={() => setCreateProductImage(null)}
              >
                {t("admin.catalog.photoRemove")}
              </button>
            ) : null}
          </div>
        </div>
        <ProductRecipeEditor
          disabled={busy}
          lines={createRecipeLines}
          onChange={setCreateRecipeLines}
        />
      </AdminFormModal>

      <AdminFormModal
        open={productModal === "edit" && editProduct != null}
        title={t("admin.catalog.editProduct")}
        wide
        busy={busy}
        submitLabel={t("common.save")}
        onClose={() => {
          setProductModal(null);
          setEditProduct(null);
          setEditRecipeLines([]);
        }}
        onSubmit={(e) => {
          e.preventDefault();
          void saveProductEdit();
        }}
      >
        {editProduct ? (
          <>
            <div>
              <label className="text-sm font-medium text-stone-600">{t("admin.catalog.name")}</label>
              <input
                className={input}
                value={editProduct.name}
                onChange={(e) => setEditProduct((x) => (x ? { ...x, name: e.target.value } : x))}
                required
                autoFocus
              />
            </div>
            <div>
              <label className="text-sm font-medium text-stone-600">{t("admin.catalog.price")}</label>
              <input
                type="number"
                step="0.01"
                min={0}
                className={input}
                value={editProduct.priceTmt || ""}
                onChange={(e) =>
                  setEditProduct((x) =>
                    x ? { ...x, priceTmt: Number(e.target.value) || 0 } : x,
                  )
                }
                required
              />
            </div>
            <div>
              <label className="text-sm font-medium text-stone-600">{t("admin.catalog.category")}</label>
              <select
                className={input}
                value={editProduct.categoryId}
                onChange={(e) =>
                  setEditProduct((x) => (x ? { ...x, categoryId: e.target.value } : x))
                }
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <label className="flex min-h-[48px] cursor-pointer items-center gap-2 text-sm text-stone-700">
              <input
                type="checkbox"
                className="h-5 w-5 rounded border-stone-300"
                checked={editProduct.active}
                onChange={(e) =>
                  setEditProduct((x) => (x ? { ...x, active: e.target.checked } : x))
                }
              />
              {t("admin.catalog.active")}
            </label>
            <div className={IS_CLOUD_PANEL ? "hidden" : undefined}>
              <label className="text-sm font-medium text-stone-600">{t("admin.catalog.photo")}</label>
              <div className="mt-1 flex flex-wrap items-center gap-3">
                {editProduct.imageUrl &&
                !editProduct.clearImage &&
                !editProduct.pendingImageBase64 ? (
                  <img
                    src={productImageDisplayUrl(editProduct.imageUrl) ?? ""}
                    alt=""
                    className="h-16 w-16 rounded-lg border border-stone-200 object-cover"
                  />
                ) : null}
                {editProduct.pendingImageBase64 && editProduct.pendingImageMime ? (
                  <span className="text-sm text-amber-900">{t("admin.catalog.photoNew")}</span>
                ) : null}
                {editProduct.clearImage ? (
                  <span className="text-sm text-stone-500">{t("admin.catalog.photoWillRemove")}</span>
                ) : null}
                <ProductImageFileInput
                  disabled={busy}
                  selectedFileName={editProduct.pendingFileName}
                  onSelect={(f) => {
                    void readImageFileForUpload(f).then((r) => {
                      if (!r.ok) {
                        setError(t(r.error));
                        return;
                      }
                      setEditProduct((x) =>
                        x
                          ? {
                              ...x,
                              pendingImageBase64: r.imageBase64,
                              pendingImageMime: r.imageMimeType,
                              pendingFileName: f.name,
                              clearImage: false,
                            }
                          : x,
                      );
                    });
                  }}
                />
                {(editProduct.imageUrl || editProduct.pendingImageBase64) &&
                !editProduct.clearImage ? (
                  <button
                    type="button"
                    className={btn}
                    disabled={busy}
                    onClick={() =>
                      setEditProduct((x) =>
                        x
                          ? {
                              ...x,
                              clearImage: true,
                              pendingImageBase64: null,
                              pendingImageMime: null,
                              pendingFileName: null,
                            }
                          : x,
                      )
                    }
                  >
                    {t("admin.catalog.photoRemove")}
                  </button>
                ) : null}
              </div>
            </div>
            <ProductRecipeEditor
              disabled={busy}
              lines={editRecipeLines}
              onChange={setEditRecipeLines}
            />
          </>
        ) : null}
      </AdminFormModal>

      <AdminFormModal
        open={tableModal === "create"}
        title={t("admin.catalog.addTable")}
        busy={busy}
        submitLabel={t("admin.catalog.addTable")}
        onClose={() => setTableModal(null)}
        onSubmit={(e) => void addTable(e)}
      >
        <div>
          <label className="text-sm font-medium text-stone-600">{t("admin.catalog.tableLabel")}</label>
          <input
            className={input}
            value={tableForm.label}
            onChange={(e) => setTableForm((t) => ({ ...t, label: e.target.value }))}
            required
            autoFocus
          />
        </div>
      </AdminFormModal>

      <AdminFormModal
        open={tableModal === "edit" && editTable != null}
        title={t("admin.catalog.editTable")}
        busy={busy}
        submitLabel={t("common.save")}
        onClose={() => {
          setTableModal(null);
          setEditTable(null);
        }}
        onSubmit={(e) => {
          e.preventDefault();
          void saveTableEdit();
        }}
      >
        {editTable ? (
          <>
            <div>
              <label className="text-sm font-medium text-stone-600">{t("admin.catalog.tableLabel")}</label>
              <input
                className={input}
                value={editTable.label}
                onChange={(e) => setEditTable((x) => (x ? { ...x, label: e.target.value } : x))}
                required
                autoFocus
              />
            </div>
            <label className="flex min-h-[48px] cursor-pointer items-center gap-2 text-sm text-stone-700">
              <input
                type="checkbox"
                className="h-5 w-5 rounded border-stone-300"
                checked={editTable.active}
                onChange={(e) =>
                  setEditTable((x) => (x ? { ...x, active: e.target.checked } : x))
                }
              />
              {t("admin.catalog.active")}
            </label>
          </>
        ) : null}
      </AdminFormModal>
    </div>
  );
}
