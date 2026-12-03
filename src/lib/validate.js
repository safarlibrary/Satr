export const normalizePhone = (phone) =>
  String(phone ?? "").replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660).replace(/\D/g, "").replace(/^00/, "").replace(/^966/, "").replace(/^0*(?=5)/, "0");
export const isSaudiMobile = (c) => /^05\d{8}$/.test(normalizePhone(c));
