import { boolean, check, foreignKey, index, integer, jsonb, pgTable, primaryKey, real, smallint, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";

export const user = pgTable("user", {
  id: text("id").primaryKey(), name: text("name").notNull(), email: text("email").notNull().unique(),
  emailVerified: boolean("emailVerified").notNull().default(false), image: text("image"),
  createdAt: timestamp("createdAt", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).notNull().defaultNow(),
});
export const session = pgTable("session", {
  id: text("id").primaryKey(), expiresAt: timestamp("expiresAt", { withTimezone: true }).notNull(),
  token: text("token").notNull().unique(), createdAt: timestamp("createdAt", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).notNull().defaultNow(), ipAddress: text("ipAddress"), userAgent: text("userAgent"),
  userId: text("userId").notNull().references(() => user.id, { onDelete: "cascade" }),
}, (table) => [index("session_user_id_idx").on(table.userId)]);
export const account = pgTable("account", {
  id: text("id").primaryKey(), accountId: text("accountId").notNull(), providerId: text("providerId").notNull(),
  userId: text("userId").notNull().references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("accessToken"), refreshToken: text("refreshToken"), idToken: text("idToken"),
  accessTokenExpiresAt: timestamp("accessTokenExpiresAt", { withTimezone: true }), refreshTokenExpiresAt: timestamp("refreshTokenExpiresAt", { withTimezone: true }),
  scope: text("scope"), password: text("password"), createdAt: timestamp("createdAt", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("account_user_id_idx").on(table.userId)]);
export const verification = pgTable("verification", {
  id: text("id").primaryKey(), identifier: text("identifier").notNull(), value: text("value").notNull(),
  expiresAt: timestamp("expiresAt", { withTimezone: true }).notNull(), createdAt: timestamp("createdAt", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updatedAt", { withTimezone: true }).notNull().defaultNow(),
});

export const userProfiles = pgTable("user_profiles", {
  userId: text("user_id").primaryKey().references(() => user.id, { onDelete: "cascade" }),
  city: text("city").notNull(), addressLabel: text("address_label"), addressLine: text("address_line"),
  latitude: real("latitude"), longitude: real("longitude"), diet: text("diet", { enum: ["veg", "eggetarian", "nonveg", "jain"] }).notNull(),
  allergens: jsonb("allergens").$type<string[]>().notNull().default(sql`'[]'::jsonb`), defaultBudget: integer("default_budget"),
  isEvaluationUser: boolean("is_evaluation_user").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [check("profile_budget_nonnegative", sql`${table.defaultBudget} is null or ${table.defaultBudget} >= 0`), check("profile_diet_values", sql`${table.diet} in ('veg','eggetarian','nonveg','jain')`)]);
export const apiTokens = pgTable("api_tokens", {
  id: uuid("id").defaultRandom().primaryKey(), userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(), label: text("label").notNull().default("mcp"),
  expiresAt: timestamp("expires_at", { withTimezone: true }), revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("api_tokens_user_id_idx").on(table.userId)]);
export const evaluationRateLimits = pgTable("evaluation_rate_limits", {
  bucketKey: text("bucket_key").primaryKey(), count: integer("count").notNull(), resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
}, (table) => [index("evaluation_rate_limits_expiry_idx").on(table.resetAt)]);

export const restaurants = pgTable("restaurants", {
  id: text("id").primaryKey(), name: text("name").notNull(), city: text("city").notNull(), cuisine: text("cuisine").notNull(),
  description: text("description").notNull(), lat: real("lat").notNull(), lng: real("lng").notNull(), rating: real("rating").notNull(),
  openHours: text("open_hours").notNull(), isOpen: boolean("is_open").notNull(), priceBand: smallint("price_band").notNull(),
  sourceUpdatedAt: timestamp("source_updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("restaurants_city_cuisine_idx").on(table.city, table.cuisine), check("restaurant_price_band_range", sql`${table.priceBand} between 1 and 4`)]);
export const dishes = pgTable("dishes", {
  id: text("id").primaryKey(), restaurantId: text("restaurant_id").notNull().references(() => restaurants.id, { onDelete: "restrict" }),
  name: text("name").notNull(), vegType: text("veg_type", { enum: ["veg", "egg", "nonveg"] }).notNull(), jainFriendly: boolean("jain_friendly").notNull(),
  spiceLevel: smallint("spice_level").notNull(), allergens: jsonb("allergens").$type<string[]>().notNull(), price: integer("price").notNull(), prepMinutes: integer("prep_minutes").notNull(), rating: real("rating").notNull(),
}, (table) => [index("dishes_restaurant_id_idx").on(table.restaurantId), index("dishes_price_idx").on(table.price), check("dish_spice_range", sql`${table.spiceLevel} between 0 and 5`), check("dish_price_nonnegative", sql`${table.price} >= 0`), check("dish_veg_type_values", sql`${table.vegType} in ('veg','egg','nonveg')`), check("dish_allergens_array", sql`jsonb_typeof(${table.allergens}) = 'array'`), check("dish_prep_nonnegative", sql`${table.prepMinutes} >= 0`)]);

export const carts = pgTable("carts", {
  id: uuid("id").defaultRandom().primaryKey(), userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  restaurantId: text("restaurant_id").notNull().references(() => restaurants.id, { onDelete: "restrict" }),
  status: text("status", { enum: ["active", "locked", "ordered", "abandoned"] }).notNull().default("active"), version: integer("version").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("one_active_cart_per_user_idx").on(table.userId).where(sql`${table.status} = 'active'`), uniqueIndex("carts_id_user_owner_idx").on(table.id, table.userId), index("carts_user_idx").on(table.userId), check("cart_status_values", sql`${table.status} in ('active','locked','ordered','abandoned')`)]);
export const cartItems = pgTable("cart_items", {
  id: uuid("id").defaultRandom().primaryKey(), cartId: uuid("cart_id").notNull().references(() => carts.id, { onDelete: "cascade" }),
  dishId: text("dish_id").notNull().references(() => dishes.id, { onDelete: "restrict" }), quantity: integer("quantity").notNull(), unitPrice: integer("unit_price").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("cart_item_unique_dish_idx").on(table.cartId, table.dishId), check("cart_quantity_range", sql`${table.quantity} between 1 and 99`), check("cart_item_price_nonnegative", sql`${table.unitPrice} >= 0`)]);
export const orders = pgTable("orders", {
  id: uuid("id").defaultRandom().primaryKey(), userId: text("user_id").notNull().references(() => user.id, { onDelete: "restrict" }),
  cartId: uuid("cart_id").notNull().unique().references(() => carts.id, { onDelete: "restrict" }), restaurantId: text("restaurant_id").notNull().references(() => restaurants.id, { onDelete: "restrict" }),
  status: text("status", { enum: ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"] }).notNull(),
  subtotal: integer("subtotal").notNull(), deliveryFee: integer("delivery_fee").notNull().default(0), total: integer("total").notNull(), etaMinutes: integer("eta_minutes").notNull(),
  deliveryAddress: jsonb("delivery_address").$type<{ city: string; addressLine?: string; latitude: number; longitude: number }>().notNull(),
  placedAt: timestamp("placed_at", { withTimezone: true }).notNull().defaultNow(), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("orders_user_placed_idx").on(table.userId, table.placedAt), foreignKey({ columns: [table.cartId, table.userId], foreignColumns: [carts.id, carts.userId], name: "orders_cart_user_owner_fk" }).onDelete("restrict"), check("order_status_values", sql`${table.status} in ('PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED','CANCELLED')`), check("order_amounts_nonnegative", sql`${table.subtotal} >= 0 and ${table.deliveryFee} >= 0 and ${table.total} >= 0 and ${table.etaMinutes} >= 0`)]);
export const orderItems = pgTable("order_items", {
  id: uuid("id").defaultRandom().primaryKey(), orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  dishId: text("dish_id").notNull().references(() => dishes.id, { onDelete: "restrict" }), dishName: text("dish_name").notNull(), quantity: integer("quantity").notNull(), unitPrice: integer("unit_price").notNull(),
});
export const restaurantFavorites = pgTable("restaurant_favorites", {
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  restaurantId: text("restaurant_id").notNull().references(() => restaurants.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [primaryKey({ columns: [table.userId, table.restaurantId] }), index("restaurant_favorites_user_idx").on(table.userId)]);

export const toolIdempotency = pgTable("tool_idempotency", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  key: text("key").notNull(), toolName: text("tool_name").notNull(), inputHash: text("input_hash").notNull(),
  status: text("status").notNull().default("pending"), result: jsonb("result").$type<Record<string, unknown> | null>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("tool_idempotency_user_key_uq").on(table.userId, table.key), check("tool_idempotency_status_check", sql`${table.status} in ('pending', 'completed')`), index("tool_idempotency_created_idx").on(table.createdAt)]);
export const orderStatusHistory = pgTable("order_status_history", {
  id: uuid("id").defaultRandom().primaryKey(), orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  status: text("status").notNull(), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("order_status_history_idx").on(table.orderId, table.createdAt)]);
export const groupOrders = pgTable("group_orders", {
  id: uuid("id").defaultRandom().primaryKey(), hostUserId: text("host_user_id").notNull().references(() => user.id, { onDelete: "restrict" }),
  restaurantId: text("restaurant_id").notNull().references(() => restaurants.id, { onDelete: "restrict" }),
  status: text("status", { enum: ["open", "locked", "ordered", "cancelled"] }).notNull().default("open"),
  orderId: uuid("order_id").references(() => orders.id, { onDelete: "restrict" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("group_orders_host_idx").on(table.hostUserId, table.createdAt)]);
export const groupMembers = pgTable("group_members", {
  groupId: uuid("group_id").notNull().references(() => groupOrders.id, { onDelete: "cascade" }), userId: text("user_id").notNull().references(() => user.id, { onDelete: "restrict" }),
  role: text("role", { enum: ["host", "participant"] }).notNull().default("participant"), diet: text("diet", { enum: ["veg", "eggetarian", "nonveg", "jain"] }).notNull(), allergens: jsonb("allergens").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
  joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [uniqueIndex("group_member_unique_idx").on(table.groupId, table.userId), index("group_members_user_idx").on(table.userId)]);
export const groupInvitations = pgTable("group_invitations", {
  id: uuid("id").defaultRandom().primaryKey(), groupId: uuid("group_id").notNull().references(() => groupOrders.id, { onDelete: "cascade" }), tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(), revokedAt: timestamp("revoked_at", { withTimezone: true }), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("group_invitation_active_idx").on(table.groupId, table.expiresAt)]);
export const groupItems = pgTable("group_items", {
  id: uuid("id").defaultRandom().primaryKey(), groupId: uuid("group_id").notNull().references(() => groupOrders.id, { onDelete: "cascade" }), addedBy: text("added_by").notNull().references(() => user.id, { onDelete: "restrict" }),
  dishId: text("dish_id").notNull().references(() => dishes.id, { onDelete: "restrict" }), quantity: integer("quantity").notNull(), unitPrice: integer("unit_price").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("group_items_group_idx").on(table.groupId), index("group_items_owner_idx").on(table.groupId, table.addedBy), check("group_item_quantity_check", sql`${table.quantity} between 1 and 99`)]);
export const confirmations = pgTable("confirmations", {
  id: uuid("id").defaultRandom().primaryKey(), userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  cartId: uuid("cart_id").notNull().references(() => carts.id, { onDelete: "cascade" }), cartVersion: integer("cart_version").notNull(),
  total: integer("total").notNull(), expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(), consumedAt: timestamp("consumed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("confirmations_user_expiry_idx").on(table.userId, table.expiresAt), foreignKey({ columns: [table.cartId, table.userId], foreignColumns: [carts.id, carts.userId], name: "confirmations_cart_user_owner_fk" }).onDelete("cascade")]);

export const userRelations = relations(user, ({ one, many }) => ({ profile: one(userProfiles), tokens: many(apiTokens), carts: many(carts), orders: many(orders) }));
export const restaurantRelations = relations(restaurants, ({ many }) => ({ dishes: many(dishes), carts: many(carts), orders: many(orders) }));
export const dishRelations = relations(dishes, ({ one, many }) => ({ restaurant: one(restaurants, { fields: [dishes.restaurantId], references: [restaurants.id] }), cartItems: many(cartItems), orderItems: many(orderItems) }));
export const cartRelations = relations(carts, ({ one, many }) => ({ user: one(user, { fields: [carts.userId], references: [user.id] }), restaurant: one(restaurants, { fields: [carts.restaurantId], references: [restaurants.id] }), items: many(cartItems), confirmations: many(confirmations) }));
export const cartItemRelations = relations(cartItems, ({ one }) => ({ cart: one(carts, { fields: [cartItems.cartId], references: [carts.id] }), dish: one(dishes, { fields: [cartItems.dishId], references: [dishes.id] }) }));
export const orderRelations = relations(orders, ({ one, many }) => ({ user: one(user, { fields: [orders.userId], references: [user.id] }), items: many(orderItems), statuses: many(orderStatusHistory) }));

export const schema = { user, session, account, verification, userProfiles, apiTokens, evaluationRateLimits, restaurantFavorites, toolIdempotency, groupOrders, groupMembers, groupInvitations, groupItems, restaurants, dishes, carts, cartItems, orders, orderItems, orderStatusHistory, confirmations };
