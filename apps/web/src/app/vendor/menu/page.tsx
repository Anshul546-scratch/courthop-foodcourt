'use client';

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Plus, Utensils } from 'lucide-react';
import type { CreateMenuItemRequest, DietaryType, MenuItem, VendorProfile } from '@foodcourt/shared';
import { formatMoney } from '@foodcourt/shared';
import { apiClient } from '@/lib/client';
import { getVendorSession } from '@/lib/vendor-session';
import { Navbar } from '@/components/Navbar';
import { getApiBaseUrl } from '@/lib/client';

export default function VendorMenuPage() {
  const router = useRouter();
  const [checked, setChecked] = useState(false);
  const [profile, setProfile] = useState<VendorProfile | null>(null);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [cuisine, setCuisine] = useState('');
  const [dietaryType, setDietaryType] = useState<DietaryType>('VEG');
  const [price, setPrice] = useState('');
  const [prepMins, setPrepMins] = useState('10');
  const [imageUrl, setImageUrl] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [ingredients, setIngredients] = useState('');
  const [ingredientOptions, setIngredientOptions] = useState<string[]>([]);
  const [allergens, setAllergens] = useState<string[]>([]);
  const allergenOptions = ['eggs', 'dairy', 'peanuts', 'nuts', 'shellfish', 'wheat', 'soy', 'butter'];

  useEffect(() => {
    if (!getVendorSession()) {
      router.replace('/vendor/login');
      return;
    }
    setChecked(true);
    apiClient.getVendorProfile()
      .then(({ profile: result }) => {
        setProfile(result);
        setItems(result.menuItems);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load menu'));
    apiClient.getVendorMenuSuggestions()
      .then(({ ingredients: results }) => setIngredientOptions(results))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load ingredient suggestions'));
  }, [router]);

  async function addItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    setBusy(true);
    const payload: CreateMenuItemRequest = {
      name,
      description,
      category,
      cuisine,
      dietaryType,
      priceCents: Math.round(Number(price) * 100),
      prepMins: Number(prepMins),
      imageUrl: imageUrl.trim() || undefined,
      ingredients: ingredients.split(',').map((entry) => entry.trim()).filter(Boolean),
      allergens,
    };
    try {
      const { menuItem } = await apiClient.createVendorMenuItem(payload);
      setItems((current) => [...current, menuItem].sort((a, b) => a.name.localeCompare(b.name)));
      setProfile((current) => current ? {
        ...current,
        outlet: {
          ...current.outlet,
          cuisines: current.outlet.cuisines.some((entry) => entry.toLowerCase() === cuisine.trim().toLowerCase())
            ? current.outlet.cuisines
            : [...current.outlet.cuisines, cuisine.trim()],
        },
      } : current);
      setName('');
      setDescription('');
      setCategory('');
      setCuisine('');
      setPrice('');
      setPrepMins('10');
      setImageUrl('');
      setIngredients('');
      setAllergens([]);
      setSuccess('Dish added to your menu and made available to customers.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add dish');
    } finally {
      setBusy(false);
    }
  }

  async function toggleAvailability(item: MenuItem) {
    setError(null);
    try {
      const { menuItem } = await apiClient.updateVendorMenuAvailability(item.id, !item.isAvailable);
      setItems((current) => current.map((entry) => entry.id === item.id ? menuItem : entry));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update item availability');
    }
  }

  async function uploadImage(file?: File) {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024) {
      setError('Choose a JPEG, PNG, or WebP image up to 2 MB.');
      return;
    }
    setError(null);
    setUploadingImage(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Could not read the selected image'));
        reader.onload = () => typeof reader.result === 'string'
          ? resolve(reader.result)
          : reject(new Error('Could not read the selected image'));
        reader.readAsDataURL(file);
      });
      const imageData = dataUrl.split(',')[1];
      if (!imageData) throw new Error('Invalid image data');
      const { path } = await apiClient.uploadVendorMenuImage(file.type, imageData);
      setImageUrl(new URL(path, getApiBaseUrl()).toString());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload photo');
    } finally {
      setUploadingImage(false);
    }
  }

  if (!checked) return <main className="grid min-h-screen place-items-center text-sm text-slate-500">Opening menu…</main>;

  const field = 'mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-3 text-sm text-slate-950 outline-none focus:border-orange-500 focus:ring-4 focus:ring-orange-100';
  return (
    <main className="min-h-screen bg-slate-100">
      <Navbar />
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-orange-700">Vendor menu</p>
            <h1 className="mt-1 text-xl font-black text-slate-950">{profile?.outlet.name ?? 'Manage menu'}</h1>
          </div>
          <Link href="/vendor" className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"><ArrowLeft className="h-4 w-4" /> Dashboard</Link>
        </div>
      </header>

      <div className="mx-auto grid max-w-6xl gap-5 px-4 py-7 sm:px-6 lg:grid-cols-[1fr_0.9fr]">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-lg font-black text-slate-950">Add a dish</h2>
          <p className="mt-1 text-sm text-slate-500">Set the customer-facing description, cuisine, dietary type, price, and preparation time.</p>
          <form onSubmit={addItem} className="mt-5 space-y-4">
            <label className="block text-sm font-semibold text-slate-700">Dish name<input className={field} value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} /></label>
            <label className="block text-sm font-semibold text-slate-700">Description<textarea className={field} value={description} onChange={(e) => setDescription(e.target.value)} rows={3} maxLength={300} required /></label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-semibold text-slate-700">Menu category<input className={field} value={category} onChange={(e) => setCategory(e.target.value)} required maxLength={50} placeholder="Mains, sides, drinks…" /></label>
              <label className="block text-sm font-semibold text-slate-700">Cuisine<input className={field} value={cuisine} onChange={(e) => setCuisine(e.target.value)} required maxLength={40} placeholder="e.g. South Indian" /></label>
              <label className="block text-sm font-semibold text-slate-700">Dietary type<select className={field} value={dietaryType} onChange={(e) => setDietaryType(e.target.value as DietaryType)}><option value="VEG">Vegetarian</option><option value="NON_VEG">Non-vegetarian</option><option value="VEGAN">Vegan</option></select></label>
              <label className="block text-sm font-semibold text-slate-700">Price (₹, inclusive of taxes)<input className={field} type="number" min="0.01" step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} required /></label>
              <label className="block text-sm font-semibold text-slate-700">Prep time (minutes)<input className={field} type="number" min="1" max="240" step="1" value={prepMins} onChange={(e) => setPrepMins(e.target.value)} required /></label>
              <label className="block text-sm font-semibold text-slate-700">Photo upload (optional)<input className={field} type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => uploadImage(e.target.files?.[0])} /></label>
              <label className="block text-sm font-semibold text-slate-700">Or paste photo URL<input className={field} type="url" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="https://…" /></label>
            </div>
            {uploadingImage && <p role="status" className="text-xs text-slate-500">Uploading photo…</p>}
            {imageUrl && <img src={imageUrl} alt="Dish preview" className="h-32 w-32 rounded-xl object-cover" />}
            <label className="block text-sm font-semibold text-slate-700">Ingredients, separated by commas<input className={field} value={ingredients} onChange={(e) => setIngredients(e.target.value)} placeholder="Tomato, basil, olive oil" required /></label>
            {ingredientOptions.length > 0 && <div><p className="text-xs text-slate-500">Add an existing ingredient:</p><div className="mt-2 flex flex-wrap gap-2">{ingredientOptions.map((option) => <button key={option} type="button" onClick={() => setIngredients((current) => {
              const entries = current.split(',').map((entry) => entry.trim()).filter(Boolean);
              return entries.some((entry) => entry.toLowerCase() === option.toLowerCase()) ? current : [...entries, option].join(', ');
            })} className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">{option} +</button>)}</div></div>}
            <fieldset><legend className="text-sm font-semibold text-slate-700">Contains</legend><div className="mt-2 flex flex-wrap gap-2">{allergenOptions.map((allergen) => <label key={allergen} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold capitalize text-slate-700"><input type="checkbox" checked={allergens.includes(allergen)} onChange={(event) => setAllergens((current) => event.target.checked ? [...current, allergen] : current.filter((entry) => entry !== allergen))} />{allergen}</label>)}</div></fieldset>
            {error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2.5 text-sm text-rose-700">{error}</p>}
            {success && <p role="status" className="rounded-xl bg-emerald-50 px-3 py-2.5 text-sm text-emerald-700">{success}</p>}
            <button type="submit" disabled={busy || uploadingImage} className="inline-flex items-center gap-2 rounded-xl bg-orange-600 px-4 py-3 text-sm font-bold text-white hover:bg-orange-700 disabled:opacity-60"><Plus className="h-4 w-4" />{busy ? 'Adding…' : 'Add dish'}</button>
          </form>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div><h2 className="text-lg font-black text-slate-950">Your menu</h2><p className="mt-1 text-sm text-slate-500">{items.length} {items.length === 1 ? 'dish' : 'dishes'} · customers see available items when you go live</p></div>
            <Utensils className="h-5 w-5 text-orange-600" />
          </div>
          <div className="mt-5 space-y-3">
            {items.length === 0 ? <p className="rounded-xl border border-dashed border-slate-300 p-7 text-center text-sm text-slate-500">No dishes yet. Add your first menu item.</p> : items.map((item) => (
              <article key={item.id} className="rounded-xl border border-slate-200 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div><h3 className="font-bold text-slate-900">{item.name}</h3><p className="mt-1 text-xs text-slate-500">{item.category} · {item.cuisine} · {item.dietaryType.replace('_', ' ')}</p></div>
                  <span className="shrink-0 font-bold text-slate-900">{formatMoney(item.priceCents)}</span>
                </div>
                {item.description && <p className="mt-2 text-sm leading-5 text-slate-600">{item.description}</p>}
                {item.ingredients?.length ? <p className="mt-2 text-xs text-slate-500">Ingredients: {item.ingredients.join(', ')}</p> : null}
                {item.allergens?.length ? <p className="mt-1 text-xs text-amber-700">Contains: {item.allergens.join(', ')}</p> : null}
                <div className="mt-3 flex items-center justify-between"><p className="text-xs text-slate-400">{item.prepMins} min prep · {item.isAvailable ? 'Available' : 'Out of stock'}</p><button type="button" role="switch" aria-label={`${item.name} availability`} aria-checked={item.isAvailable} onClick={() => toggleAvailability(item)} className={`relative h-6 w-11 rounded-full transition ${item.isAvailable ? 'bg-emerald-600' : 'bg-slate-300'}`}><span className={`absolute top-1 h-4 w-4 rounded-full bg-white transition ${item.isAvailable ? 'left-6' : 'left-1'}`} /></button></div>
              </article>
            ))}
          </div>
          {profile && <p className="mt-5 border-t border-slate-100 pt-4 text-xs leading-5 text-slate-500">Cuisines on your outlet: {profile.outlet.cuisines.join(', ')}</p>}
        </section>
      </div>
    </main>
  );
}
