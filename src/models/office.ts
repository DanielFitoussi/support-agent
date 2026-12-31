import { model, Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';

const officeSchema = new Schema({
  customerId: { type: String, required: true, unique: true, match: /^C-\d{4,}$/ },
  name: { type: String, required: true },
  size: { type: String, required: true, enum: ['small', 'large'] as const },
  passwordHash: { type: String, required: true },
});

export type Office = InferSchemaType<typeof officeSchema>;
export type OfficeDocument = HydratedDocument<Office>;
export const OfficeModel = model('Office', officeSchema);
