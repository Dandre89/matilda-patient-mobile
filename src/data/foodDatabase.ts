// Ported verbatim from the web app's src/data/foodDatabase.ts -- same
// 47-item reference dataset, same shape. This is reference/lookup data
// (what a food is called and its real macros), not UI chrome, matching
// the web app's own "not user-facing text to translate" classification
// of this file in its i18n sweep.

export interface FoodItem {
  id: string;
  name: string;
  category: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sugar: number;
  sodium: number;
  servingSize: number;
  servingUnit: string;
}

export const FOOD_DATABASE: FoodItem[] = [
  { id: 'chicken-breast', name: 'Chicken Breast (cooked)', category: 'Proteins', calories: 165, protein: 31, carbs: 0, fat: 3.6, fiber: 0, sugar: 0, sodium: 74, servingSize: 100, servingUnit: 'g' },
  { id: 'ground-beef-85', name: 'Ground Beef 85% lean', category: 'Proteins', calories: 215, protein: 22, carbs: 0, fat: 14, fiber: 0, sugar: 0, sodium: 77, servingSize: 100, servingUnit: 'g' },
  { id: 'salmon', name: 'Atlantic Salmon (cooked)', category: 'Proteins', calories: 208, protein: 28, carbs: 0, fat: 10, fiber: 0, sugar: 0, sodium: 59, servingSize: 100, servingUnit: 'g' },
  { id: 'tuna-canned', name: 'Canned Tuna in Water', category: 'Proteins', calories: 109, protein: 24, carbs: 0, fat: 1, fiber: 0, sugar: 0, sodium: 287, servingSize: 100, servingUnit: 'g' },
  { id: 'eggs-whole', name: 'Egg (whole, large)', category: 'Proteins', calories: 72, protein: 6.3, carbs: 0.4, fat: 5, fiber: 0, sugar: 0.2, sodium: 71, servingSize: 1, servingUnit: 'egg' },
  { id: 'egg-whites', name: 'Egg Whites', category: 'Proteins', calories: 17, protein: 3.6, carbs: 0.2, fat: 0.1, fiber: 0, sugar: 0.2, sodium: 55, servingSize: 1, servingUnit: 'egg' },
  { id: 'greek-yogurt', name: 'Greek Yogurt (plain, 2%)', category: 'Proteins', calories: 100, protein: 17, carbs: 6, fat: 3, fiber: 0, sugar: 4, sodium: 65, servingSize: 170, servingUnit: 'g' },
  { id: 'cottage-cheese', name: 'Cottage Cheese (2%)', category: 'Proteins', calories: 90, protein: 12, carbs: 5, fat: 2.5, fiber: 0, sugar: 4, sodium: 360, servingSize: 100, servingUnit: 'g' },
  { id: 'turkey-breast', name: 'Turkey Breast (cooked)', category: 'Proteins', calories: 135, protein: 30, carbs: 0, fat: 1, fiber: 0, sugar: 0, sodium: 68, servingSize: 100, servingUnit: 'g' },
  { id: 'shrimp', name: 'Shrimp (cooked)', category: 'Proteins', calories: 99, protein: 24, carbs: 0, fat: 0.3, fiber: 0, sugar: 0, sodium: 224, servingSize: 100, servingUnit: 'g' },
  { id: 'white-rice', name: 'White Rice (cooked)', category: 'Grains', calories: 206, protein: 4.2, carbs: 45, fat: 0.4, fiber: 0.6, sugar: 0, sodium: 1, servingSize: 186, servingUnit: 'g' },
  { id: 'brown-rice', name: 'Brown Rice (cooked)', category: 'Grains', calories: 216, protein: 5, carbs: 45, fat: 1.8, fiber: 3.5, sugar: 0, sodium: 10, servingSize: 195, servingUnit: 'g' },
  { id: 'oatmeal', name: 'Oatmeal (cooked)', category: 'Grains', calories: 166, protein: 5.9, carbs: 32, fat: 3.6, fiber: 4, sugar: 0.6, sodium: 9, servingSize: 234, servingUnit: 'g' },
  { id: 'whole-wheat-bread', name: 'Whole Wheat Bread', category: 'Grains', calories: 81, protein: 4, carbs: 15, fat: 1.1, fiber: 1.9, sugar: 1.6, sodium: 146, servingSize: 1, servingUnit: 'slice' },
  { id: 'white-bread', name: 'White Bread', category: 'Grains', calories: 79, protein: 2.7, carbs: 15, fat: 1, fiber: 0.6, sugar: 1.5, sodium: 142, servingSize: 1, servingUnit: 'slice' },
  { id: 'pasta', name: 'Pasta (cooked)', category: 'Grains', calories: 220, protein: 8, carbs: 43, fat: 1.3, fiber: 2.5, sugar: 0.6, sodium: 1, servingSize: 140, servingUnit: 'g' },
  { id: 'quinoa', name: 'Quinoa (cooked)', category: 'Grains', calories: 222, protein: 8.1, carbs: 39, fat: 3.5, fiber: 5, sugar: 1.6, sodium: 13, servingSize: 185, servingUnit: 'g' },
  { id: 'sweet-potato', name: 'Sweet Potato (baked)', category: 'Grains', calories: 103, protein: 2.3, carbs: 24, fat: 0.1, fiber: 3.8, sugar: 7.4, sodium: 41, servingSize: 130, servingUnit: 'g' },
  { id: 'broccoli', name: 'Broccoli (raw)', category: 'Vegetables', calories: 31, protein: 2.6, carbs: 6, fat: 0.3, fiber: 2.4, sugar: 1.6, sodium: 30, servingSize: 91, servingUnit: 'g' },
  { id: 'spinach', name: 'Spinach (raw)', category: 'Vegetables', calories: 7, protein: 0.9, carbs: 1.1, fat: 0.1, fiber: 0.7, sugar: 0.1, sodium: 24, servingSize: 30, servingUnit: 'g' },
  { id: 'bell-pepper', name: 'Bell Pepper (red, raw)', category: 'Vegetables', calories: 31, protein: 0.9, carbs: 7.5, fat: 0.3, fiber: 2.1, sugar: 5, sodium: 4, servingSize: 92, servingUnit: 'g' },
  { id: 'cucumber', name: 'Cucumber (raw)', category: 'Vegetables', calories: 16, protein: 0.7, carbs: 3.6, fat: 0.1, fiber: 0.5, sugar: 1.7, sodium: 2, servingSize: 99, servingUnit: 'g' },
  { id: 'carrots', name: 'Carrots (raw)', category: 'Vegetables', calories: 41, protein: 0.9, carbs: 10, fat: 0.2, fiber: 2.8, sugar: 4.7, sodium: 69, servingSize: 61, servingUnit: 'g' },
  { id: 'avocado', name: 'Avocado', category: 'Vegetables', calories: 240, protein: 3, carbs: 12.8, fat: 22, fiber: 9.6, sugar: 1, sodium: 11, servingSize: 150, servingUnit: 'g' },
  { id: 'tomato', name: 'Tomato (raw)', category: 'Vegetables', calories: 22, protein: 1.1, carbs: 4.8, fat: 0.2, fiber: 1.5, sugar: 3.2, sodium: 6, servingSize: 123, servingUnit: 'g' },
  { id: 'kale', name: 'Kale (raw)', category: 'Vegetables', calories: 33, protein: 2.9, carbs: 6, fat: 0.5, fiber: 2, sugar: 1.6, sodium: 38, servingSize: 67, servingUnit: 'g' },
  { id: 'banana', name: 'Banana', category: 'Fruits', calories: 105, protein: 1.3, carbs: 27, fat: 0.4, fiber: 3.1, sugar: 14.4, sodium: 1, servingSize: 1, servingUnit: 'medium' },
  { id: 'apple', name: 'Apple', category: 'Fruits', calories: 95, protein: 0.5, carbs: 25, fat: 0.3, fiber: 4.4, sugar: 19, sodium: 2, servingSize: 1, servingUnit: 'medium' },
  { id: 'strawberries', name: 'Strawberries', category: 'Fruits', calories: 46, protein: 1, carbs: 11, fat: 0.4, fiber: 2.9, sugar: 7, sodium: 1, servingSize: 150, servingUnit: 'g' },
  { id: 'blueberries', name: 'Blueberries', category: 'Fruits', calories: 84, protein: 1.1, carbs: 21, fat: 0.5, fiber: 3.6, sugar: 14.7, sodium: 1, servingSize: 148, servingUnit: 'g' },
  { id: 'orange', name: 'Orange', category: 'Fruits', calories: 62, protein: 1.2, carbs: 15, fat: 0.2, fiber: 3.1, sugar: 12.2, sodium: 0, servingSize: 1, servingUnit: 'medium' },
  { id: 'grapes', name: 'Grapes (red)', category: 'Fruits', calories: 104, protein: 1.1, carbs: 27, fat: 0.2, fiber: 1.4, sugar: 23.4, sodium: 3, servingSize: 151, servingUnit: 'g' },
  { id: 'whole-milk', name: 'Whole Milk', category: 'Dairy', calories: 149, protein: 8, carbs: 12, fat: 8, fiber: 0, sugar: 12, sodium: 105, servingSize: 244, servingUnit: 'ml' },
  { id: 'skim-milk', name: 'Skim Milk', category: 'Dairy', calories: 83, protein: 8.3, carbs: 12.2, fat: 0.2, fiber: 0, sugar: 12.2, sodium: 103, servingSize: 244, servingUnit: 'ml' },
  { id: 'cheddar-cheese', name: 'Cheddar Cheese', category: 'Dairy', calories: 113, protein: 7, carbs: 0.4, fat: 9.3, fiber: 0, sugar: 0.1, sodium: 182, servingSize: 28, servingUnit: 'g' },
  { id: 'mozzarella', name: 'Mozzarella', category: 'Dairy', calories: 85, protein: 6.3, carbs: 0.6, fat: 6.3, fiber: 0, sugar: 0.3, sodium: 138, servingSize: 28, servingUnit: 'g' },
  { id: 'butter', name: 'Butter', category: 'Dairy', calories: 102, protein: 0.1, carbs: 0, fat: 11.5, fiber: 0, sugar: 0, sodium: 82, servingSize: 14, servingUnit: 'g' },
  { id: 'black-beans', name: 'Black Beans (cooked)', category: 'Legumes', calories: 227, protein: 15.2, carbs: 40.8, fat: 0.9, fiber: 15, sugar: 0.6, sodium: 2, servingSize: 172, servingUnit: 'g' },
  { id: 'chickpeas', name: 'Chickpeas (cooked)', category: 'Legumes', calories: 269, protein: 14.5, carbs: 45, fat: 4.2, fiber: 12.5, sugar: 7.9, sodium: 11, servingSize: 164, servingUnit: 'g' },
  { id: 'lentils', name: 'Lentils (cooked)', category: 'Legumes', calories: 230, protein: 17.9, carbs: 40, fat: 0.8, fiber: 15.6, sugar: 3.6, sodium: 4, servingSize: 198, servingUnit: 'g' },
  { id: 'peanut-butter', name: 'Peanut Butter', category: 'Legumes', calories: 188, protein: 8, carbs: 7, fat: 16, fiber: 2, sugar: 3, sodium: 147, servingSize: 32, servingUnit: 'g' },
  { id: 'almonds', name: 'Almonds', category: 'Nuts & Seeds', calories: 164, protein: 6, carbs: 6.1, fat: 14.2, fiber: 3.5, sugar: 1.2, sodium: 0, servingSize: 28, servingUnit: 'g' },
  { id: 'walnuts', name: 'Walnuts', category: 'Nuts & Seeds', calories: 185, protein: 4.3, carbs: 3.9, fat: 18.5, fiber: 1.9, sugar: 0.7, sodium: 1, servingSize: 28, servingUnit: 'g' },
  { id: 'chia-seeds', name: 'Chia Seeds', category: 'Nuts & Seeds', calories: 138, protein: 4.7, carbs: 12, fat: 8.7, fiber: 9.8, sugar: 0, sodium: 5, servingSize: 28, servingUnit: 'g' },
  { id: 'pumpkin-seeds', name: 'Pumpkin Seeds', category: 'Nuts & Seeds', calories: 151, protein: 8.5, carbs: 5, fat: 13, fiber: 1.1, sugar: 0.3, sodium: 5, servingSize: 28, servingUnit: 'g' },
  { id: 'coffee-black', name: 'Black Coffee', category: 'Beverages', calories: 2, protein: 0.3, carbs: 0, fat: 0, fiber: 0, sugar: 0, sodium: 5, servingSize: 240, servingUnit: 'ml' },
  { id: 'orange-juice', name: 'Orange Juice (fresh)', category: 'Beverages', calories: 112, protein: 1.7, carbs: 26, fat: 0.5, fiber: 0.5, sugar: 20.8, sodium: 2, servingSize: 248, servingUnit: 'ml' },
  { id: 'protein-shake', name: 'Whey Protein Shake', category: 'Beverages', calories: 130, protein: 25, carbs: 5, fat: 2, fiber: 0, sugar: 3, sodium: 120, servingSize: 1, servingUnit: 'scoop' },
  { id: 'dark-chocolate', name: 'Dark Chocolate (70%+)', category: 'Snacks', calories: 170, protein: 3, carbs: 13, fat: 12, fiber: 3.1, sugar: 6.7, sodium: 6, servingSize: 28, servingUnit: 'g' },
  { id: 'granola-bar', name: 'Granola Bar', category: 'Snacks', calories: 193, protein: 4, carbs: 29, fat: 7.6, fiber: 2.6, sugar: 11.5, sodium: 83, servingSize: 47, servingUnit: 'g' },
  { id: 'potato-chips', name: 'Potato Chips', category: 'Snacks', calories: 149, protein: 2, carbs: 15, fat: 9.5, fiber: 1.2, sugar: 0.1, sodium: 149, servingSize: 28, servingUnit: 'g' },
  { id: 'hummus', name: 'Hummus', category: 'Snacks', calories: 70, protein: 2, carbs: 6, fat: 5, fiber: 1.5, sugar: 0.1, sodium: 126, servingSize: 30, servingUnit: 'g' },
  { id: 'olive-oil', name: 'Olive Oil', category: 'Other', calories: 119, protein: 0, carbs: 0, fat: 13.5, fiber: 0, sugar: 0, sodium: 0, servingSize: 13.5, servingUnit: 'g' },
];

export const searchFoods = (query: string): FoodItem[] => {
  if (!query.trim()) return FOOD_DATABASE;
  const q = query.toLowerCase();
  return FOOD_DATABASE.filter((f) => f.name.toLowerCase().includes(q) || f.category.toLowerCase().includes(q));
};
