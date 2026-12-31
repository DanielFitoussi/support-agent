import { OfficeModel } from '../models/office';
import { SessionModel } from '../models/session';
import { hashPassword, verifyPassword } from './password-service';

const SAMPLE_OFFICES = [
  { customerId: 'C-1001', name: 'Greenfield Dental Clinic', size: 'small' },
  { customerId: 'C-1002', name: 'Harbour Insurance Group', size: 'large' },
] as const;

/** Creates the sample offices, or resets them to these values. Returns their customer IDs. */
export async function seedOffices(passwords: { small: string; large: string }): Promise<string[]> {
  for (const { customerId, name, size } of SAMPLE_OFFICES) {
    const password = passwords[size];
    const existing = await OfficeModel.findOne({ customerId });
    const keepsPassword = await verifyPassword(password, existing?.passwordHash);

    await OfficeModel.updateOne(
      { customerId },
      { $set: { name, size, ...(!keepsPassword && { passwordHash: await hashPassword(password) }) } },
      { upsert: true, runValidators: true },
    );
    if (existing && !keepsPassword) {
      await SessionModel.deleteMany({ officeId: existing._id });
    }
  }
  return SAMPLE_OFFICES.map(({ customerId }) => customerId);
}
