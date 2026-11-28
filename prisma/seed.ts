import type { PrismaClient } from "@prisma/client";
import { getPrisma } from "../src/lib/db";
import { shiftDaysIST } from "../src/lib/money";
import { storageProvider } from "../src/lib/storage";

// Valid 1x1 light-green tinted PNG buffer for seeded sample receipt previews
const SAMPLE_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAAAbElEQVR42u3QAQ0AAAwCoNm/9HI4eEEB2tXd3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d3d09HgD7hQAB7tG64AAAAABJRU5ErkJggg==";

async function ensureSampleImages(): Promise<{ puttyUrl: string; mcbUrl: string }> {
  const buf = Buffer.from(SAMPLE_PNG_BASE64, "base64");
  const puttyUrl = await storageProvider.writeNamedImageIfMissing("sample-putty-roller.png", buf);
  const mcbUrl = await storageProvider.writeNamedImageIfMissing("sample-mcb-bill.png", buf);
  return { puttyUrl, mcbUrl };
}

export async function seedData(prisma: PrismaClient): Promise<void> {
  const { puttyUrl, mcbUrl } = await ensureSampleImages();

  const d0 = shiftDaysIST(0);
  const d1 = shiftDaysIST(-1);
  const d2 = shiftDaysIST(-2);
  const d3 = shiftDaysIST(-3);
  const d4 = shiftDaysIST(-4);
  const d5 = shiftDaysIST(-5);
  const d6 = shiftDaysIST(-6);
  const d8 = shiftDaysIST(-8);

  // 1. Painter — Raju Verma (Default Demo Persona)
  await prisma.worker.create({
    data: {
      id: "worker-painter",
      fullName: "Raju Verma",
      phone: "+91 98290 11234",
      primaryTrade: "Painter",
      city: "Jaipur",
      upiId: "raju.painter@okaxis",
      publicSlug: "raju-painter",
      publicEnabled: true,
    },
  });

  await prisma.employer.createMany({
    data: [
      {
        id: "emp-ramesh",
        workerId: "worker-painter",
        name: "Ramesh Thekedar",
        phone: "9829044110",
        defaultSite: "Vaishali Nagar Site B",
      },
      {
        id: "emp-sharma",
        workerId: "worker-painter",
        name: "Sharma Ji",
        phone: "9828177220",
        defaultSite: "Malviya Nagar Flat 4B",
      },
    ],
  });

  const paidPainterInv = await prisma.invoice.create({
    data: {
      id: "inv-painter-001",
      workerId: "worker-painter",
      employerId: "emp-sharma",
      invoiceNumber: "INV-2026-001",
      totalAmount: 1400,
      paidAmount: 1400,
      status: "paid",
      reminderText:
        "Namaste Sharma Ji, aapke kaam ke ₹1,400 rupaye ka bill clear ho chuka hai. Dhanyavaad.",
    },
  });

  // Ramesh Thekedar unbilled logs total EXACT ₹1,500 pending (900 + 600).
  // After Judge Demo Step 2 saves the ₹600 pending work log, Ramesh unbilled = ₹2,100.
  await prisma.workLog.create({
    data: {
      id: "wl-painter-1",
      workerId: "worker-painter",
      employerId: "emp-ramesh",
      workDate: d2,
      taskSummary: "Interior wall scraping aur double coat primer",
      skillsJson: JSON.stringify(["Primer", "Wall Scraping", "Interior Painting"]),
      hoursWorked: 8,
      location: "Vaishali Nagar Site B",
      wageAgreed: 1200,
      amountReceived: 0,
      advanceAmount: 300,
      materialCost: 220,
      materialsNote: "Sandpaper aur masking tape",
      deductMaterial: false,
      rawTranscript:
        "Ramesh thekedar ke Vaishali Nagar site pe 8 ghante wall scraping aur primer kiya, 1200 rupaye tay hue, 300 advance mila, 220 ka sandpaper tape liya.",
    },
  });

  await prisma.workLog.create({
    data: {
      id: "wl-painter-2",
      workerId: "worker-painter",
      employerId: "emp-ramesh",
      workDate: d1,
      taskSummary: "Ceiling putty aur corner sanding",
      skillsJson: JSON.stringify(["Putty", "Sanding", "Interior Painting"]),
      hoursWorked: 5,
      location: "Vaishali Nagar Site B",
      wageAgreed: 600,
      amountReceived: 0,
      advanceAmount: 0,
      materialCost: 0,
      materialsNote: null,
      deductMaterial: false,
      rawTranscript:
        "Kal Ramesh thekedar ke site pe 5 ghante ceiling putty aur corner sanding kiya, 600 rupaye bante hain.",
    },
  });

  const wlPainter3 = await prisma.workLog.create({
    data: {
      id: "wl-painter-3",
      workerId: "worker-painter",
      employerId: "emp-sharma",
      invoiceId: paidPainterInv.id,
      workDate: d5,
      taskSummary: "Bedroom two-coat emulsion paint",
      skillsJson: JSON.stringify(["Emulsion Paint", "Interior Painting"]),
      hoursWorked: 8,
      location: "Malviya Nagar Flat 4B",
      wageAgreed: 1000,
      amountReceived: 200,
      advanceAmount: 0,
      materialCost: 180,
      materialsNote: "4-inch brush aur thinner",
      deductMaterial: false,
      rawTranscript:
        "Sharma ji ke flat 4B mein bedroom paint kiya, 1000 rupaye tay hue, 200 mile.",
    },
  });

  await prisma.workLog.create({
    data: {
      id: "wl-painter-4",
      workerId: "worker-painter",
      employerId: "emp-sharma",
      invoiceId: paidPainterInv.id,
      workDate: d6,
      taskSummary: "Balcony railing enamel touch-up",
      skillsJson: JSON.stringify(["Enamel Paint", "Metal Primer"]),
      hoursWorked: 5,
      location: "Malviya Nagar Flat 4B",
      wageAgreed: 600,
      amountReceived: 0,
      advanceAmount: 0,
      materialCost: 0,
      materialsNote: null,
      deductMaterial: false,
      rawTranscript: "Sharma ji ke balcony railing ka enamel touch-up kiya, 600 rupaye.",
    },
  });

  await prisma.attachment.create({
    data: {
      id: "att-painter-1",
      workLogId: wlPainter3.id,
      fileUrl: puttyUrl,
      caption: "Brush aur paint material parchi",
    },
  });

  // 2. Electrician — Imran Khan
  await prisma.worker.create({
    data: {
      id: "worker-electrician",
      fullName: "Imran Khan",
      phone: "+91 97920 55412",
      primaryTrade: "Electrician",
      city: "Lucknow",
      upiId: "imran.bijli@ybl",
      publicSlug: "imran-electrician",
      publicEnabled: true,
    },
  });

  await prisma.employer.createMany({
    data: [
      {
        id: "emp-verma",
        workerId: "worker-electrician",
        name: "Verma Builders",
        phone: "9792100881",
        defaultSite: "Gomti Nagar Extension",
      },
      {
        id: "emp-alok",
        workerId: "worker-electrician",
        name: "Alok Gupta",
        phone: "9415022334",
        defaultSite: "Indira Nagar Sector 11",
      },
    ],
  });

  const partialElecInv = await prisma.invoice.create({
    data: {
      id: "inv-elec-002",
      workerId: "worker-electrician",
      employerId: "emp-verma",
      invoiceNumber: "INV-2026-002",
      totalAmount: 1900,
      paidAmount: 900,
      status: "partial",
      reminderText:
        "Namaste Verma Builders ji, aapke kaam ke ₹1,000 rupaye baki hain. Kripya suvidha ke anusaar payment kar dein. Dhanyavaad.",
    },
  });

  const wlElec1 = await prisma.workLog.create({
    data: {
      id: "wl-elec-1",
      workerId: "worker-electrician",
      employerId: "emp-verma",
      invoiceId: partialElecInv.id,
      workDate: d4,
      taskSummary: "8-way MCB distribution box fitting aur earthing",
      skillsJson: JSON.stringify(["MCB Box", "Earthing", "Wiring"]),
      hoursWorked: 6,
      location: "Gomti Nagar Extension",
      wageAgreed: 1200,
      amountReceived: 0,
      advanceAmount: 0,
      materialCost: 450,
      materialsNote: "MCB isolator aur copper lugs",
      deductMaterial: false,
      rawTranscript:
        "Verma builders ke site pe MCB box aur earthing lagaya, 1200 majdoori aur 450 ka MCB spare liya.",
    },
  });

  await prisma.workLog.create({
    data: {
      id: "wl-elec-2",
      workerId: "worker-electrician",
      employerId: "emp-verma",
      invoiceId: partialElecInv.id,
      workDate: d3,
      taskSummary: "Inverter backup wiring aur changeover switch",
      skillsJson: JSON.stringify(["Inverter Wiring", "Switchboard"]),
      hoursWorked: 4,
      location: "Gomti Nagar Extension",
      wageAgreed: 700,
      amountReceived: 0,
      advanceAmount: 0,
      materialCost: 0,
      materialsNote: null,
      deductMaterial: false,
      rawTranscript: "Verma builders ke inverter wiring aur changeover switch lagaya, 700 rupaye.",
    },
  });

  await prisma.workLog.create({
    data: {
      id: "wl-elec-3",
      workerId: "worker-electrician",
      employerId: "emp-alok",
      workDate: d1,
      taskSummary: "Concealed conduit wire pulling 2 rooms",
      skillsJson: JSON.stringify(["Concealed Wiring", "Conduit"]),
      hoursWorked: 7,
      location: "Indira Nagar Sector 11",
      wageAgreed: 1500,
      amountReceived: 0,
      advanceAmount: 500,
      materialCost: 120,
      materialsNote: "PVC tape aur junction plate",
      deductMaterial: false,
      rawTranscript:
        "Kal Alok Gupta ji ke ghar dedh hazaar mein 2 kamre ki wiring kheenchi, 500 advance mila.",
    },
  });

  await prisma.workLog.create({
    data: {
      id: "wl-elec-4",
      workerId: "worker-electrician",
      employerId: "emp-alok",
      workDate: d0,
      taskSummary: "LED ceiling lights aur fan regulator fitting",
      skillsJson: JSON.stringify(["Lighting", "Fan Fitting"]),
      hoursWorked: 3,
      location: "Indira Nagar Sector 11",
      wageAgreed: 500,
      amountReceived: 0,
      advanceAmount: 0,
      materialCost: 0,
      materialsNote: null,
      deductMaterial: false,
      rawTranscript: "Aaj Alok ji ke yahan LED light aur fan lagaya, paanch sau rupaye.",
    },
  });

  await prisma.attachment.create({
    data: {
      id: "att-elec-1",
      workLogId: wlElec1.id,
      fileUrl: mcbUrl,
      caption: "MCB spare parts shop receipt",
    },
  });

  // 3. Construction Helper — Kamlesh Yadav
  await prisma.worker.create({
    data: {
      id: "worker-helper",
      fullName: "Kamlesh Yadav",
      phone: "+91 98230 99812",
      primaryTrade: "Construction Helper",
      city: "Pune",
      upiId: "kamlesh.site@okicici",
      publicSlug: "kamlesh-helper",
      publicEnabled: true,
    },
  });

  await prisma.employer.createMany({
    data: [
      {
        id: "emp-patil",
        workerId: "worker-helper",
        name: "Patil Contractor",
        phone: "9823045611",
        defaultSite: "Baner Tower C",
      },
      {
        id: "emp-deshmukh",
        workerId: "worker-helper",
        name: "Deshmukh Site",
        phone: "9822088199",
        defaultSite: "Wakad Plot 14",
      },
    ],
  });

  const disputedHelperInv = await prisma.invoice.create({
    data: {
      id: "inv-helper-003",
      workerId: "worker-helper",
      employerId: "emp-patil",
      invoiceNumber: "INV-2026-003",
      totalAmount: 1300,
      paidAmount: 600,
      status: "disputed",
      disputeNote: "Overtime 2 ghante ka ₹200 hisaab contractor ne pending rakha hai.",
      reminderText:
        "Namaste Patil Contractor ji, aapke kaam ke ₹700 rupaye baki hain. Kripya suvidha ke anusaar payment kar dein. Dhanyavaad.",
    },
  });

  await prisma.workLog.create({
    data: {
      id: "wl-helper-1",
      workerId: "worker-helper",
      employerId: "emp-patil",
      invoiceId: disputedHelperInv.id,
      workDate: d6,
      taskSummary: "Slab concrete mixing aur curing dihadi",
      skillsJson: JSON.stringify(["Concrete Mixing", "Site Dihadi", "Curing"]),
      hoursWorked: 10,
      location: "Baner Tower C",
      wageAgreed: 800,
      amountReceived: 0,
      advanceAmount: 100,
      materialCost: 0,
      materialsNote: null,
      deductMaterial: false,
      rawTranscript: "Patil contractor ke Baner site pe 10 ghante slab mixing dihadi kiya, 800 rupaye, 100 advance.",
    },
  });

  await prisma.workLog.create({
    data: {
      id: "wl-helper-2",
      workerId: "worker-helper",
      employerId: "emp-patil",
      invoiceId: disputedHelperInv.id,
      workDate: d5,
      taskSummary: "Brick shifting aur mortar preparation",
      skillsJson: JSON.stringify(["Brick Shifting", "Mortar Mixing", "Site Dihadi"]),
      hoursWorked: 8,
      location: "Baner Tower C",
      wageAgreed: 600,
      amountReceived: 0,
      advanceAmount: 0,
      materialCost: 0,
      materialsNote: null,
      deductMaterial: false,
      rawTranscript: "Patil contractor ke site pe 8 ghante eent aur masala dhoya, 600 rupaye dihadi.",
    },
  });

  await prisma.workLog.create({
    data: {
      id: "wl-helper-3",
      workerId: "worker-helper",
      employerId: "emp-deshmukh",
      workDate: d2,
      taskSummary: "Scaffolding pipe shifting aur plaster helper",
      skillsJson: JSON.stringify(["Scaffolding", "Plaster Helper", "Site Dihadi"]),
      hoursWorked: 8,
      location: "Wakad Plot 14",
      wageAgreed: 700,
      amountReceived: 200,
      advanceAmount: 0,
      materialCost: 60,
      materialsNote: "Chai bhatta aur gloves",
      deductMaterial: false,
      rawTranscript: "Deshmukh site pe 8 ghante plaster helper ka kaam kiya, 700 dihadi, 200 mile.",
    },
  });

  await prisma.workLog.create({
    data: {
      id: "wl-helper-4",
      workerId: "worker-helper",
      employerId: "emp-deshmukh",
      workDate: d0,
      taskSummary: "Cement bag unloading aur floor cleaning",
      skillsJson: JSON.stringify(["Material Unloading", "Site Dihadi"]),
      hoursWorked: 7,
      location: "Wakad Plot 14",
      wageAgreed: 650,
      amountReceived: 0,
      advanceAmount: 150,
      materialCost: 0,
      materialsNote: null,
      deductMaterial: false,
      rawTranscript: "Aaj Deshmukh site pe cement unloading kiya, 650 bante hain, 150 advance mila.",
    },
  });

  // 4. Delivery Rider — Suresh Nair
  await prisma.worker.create({
    data: {
      id: "worker-rider",
      fullName: "Suresh Nair",
      phone: "+91 98450 33190",
      primaryTrade: "Delivery Rider",
      city: "Bengaluru",
      upiId: "suresh.rides@okhdfcbank",
      publicSlug: "suresh-rider",
      publicEnabled: true,
    },
  });

  await prisma.employer.createMany({
    data: [
      {
        id: "emp-quickkirana",
        workerId: "worker-rider",
        name: "QuickKirana Hub",
        phone: "9845011900",
        defaultSite: "Indiranagar Dark Store",
      },
      {
        id: "emp-freshmart",
        workerId: "worker-rider",
        name: "FreshMart Express",
        phone: "9845088700",
        defaultSite: "Koramangala 4th Block",
      },
    ],
  });

  const unpaidRiderInv = await prisma.invoice.create({
    data: {
      id: "inv-rider-004",
      workerId: "worker-rider",
      employerId: "emp-quickkirana",
      invoiceNumber: "INV-2026-004",
      totalAmount: 1700,
      paidAmount: 0,
      status: "unpaid",
      reminderText:
        "Namaste QuickKirana Hub ji, aapke kaam ke ₹1,700 rupaye baki hain. Kripya suvidha ke anusaar payment kar dein. Dhanyavaad.",
    },
  });

  await prisma.workLog.create({
    data: {
      id: "wl-rider-1",
      workerId: "worker-rider",
      employerId: "emp-quickkirana",
      invoiceId: unpaidRiderInv.id,
      workDate: d8,
      taskSummary: "24 grocery parcel drops scooty morning shift",
      skillsJson: JSON.stringify(["Scooty Delivery", "Parcel Drops", "Last Mile"]),
      hoursWorked: 8,
      location: "Indiranagar Dark Store",
      wageAgreed: 950,
      amountReceived: 0,
      advanceAmount: 0,
      materialCost: 220,
      materialsNote: "Scooty petrol",
      deductMaterial: false,
      rawTranscript:
        "QuickKirana Indiranagar se 24 parcel scooty pe drop kiye, 950 payout aur 220 ka petrol.",
    },
  });

  await prisma.workLog.create({
    data: {
      id: "wl-rider-2",
      workerId: "worker-rider",
      employerId: "emp-quickkirana",
      invoiceId: unpaidRiderInv.id,
      workDate: d4,
      taskSummary: "19 express parcel deliveries evening shift",
      skillsJson: JSON.stringify(["Scooty Delivery", "Express Drops"]),
      hoursWorked: 7,
      location: "Indiranagar Dark Store",
      wageAgreed: 750,
      amountReceived: 0,
      advanceAmount: 0,
      materialCost: 180,
      materialsNote: "Scooty petrol",
      deductMaterial: false,
      rawTranscript: "QuickKirana evening shift 19 delivery ki, 750 payout, 180 petrol kharch.",
    },
  });

  await prisma.workLog.create({
    data: {
      id: "wl-rider-3",
      workerId: "worker-rider",
      employerId: "emp-freshmart",
      workDate: d1,
      taskSummary: "28 crate drops morning slot Koramangala",
      skillsJson: JSON.stringify(["Scooty Delivery", "Crate Drops", "Cash Reconciliation"]),
      hoursWorked: 9,
      location: "Koramangala 4th Block",
      wageAgreed: 1100,
      amountReceived: 300,
      advanceAmount: 0,
      materialCost: 250,
      materialsNote: "Scooty petrol",
      deductMaterial: false,
      rawTranscript: "Kal FreshMart mein 9 ghante delivery kiya, 1100 payout, 300 mile, 250 petrol.",
    },
  });

  await prisma.workLog.create({
    data: {
      id: "wl-rider-4",
      workerId: "worker-rider",
      employerId: "emp-freshmart",
      workDate: d0,
      taskSummary: "16 afternoon grocery orders + COD handoff",
      skillsJson: JSON.stringify(["Scooty Delivery", "COD Settlement"]),
      hoursWorked: 6,
      location: "Koramangala 4th Block",
      wageAgreed: 700,
      amountReceived: 0,
      advanceAmount: 0,
      materialCost: 150,
      materialsNote: "Scooty petrol",
      deductMaterial: false,
      rawTranscript: "Aaj FreshMart ke 16 order deliver kiye, 700 payout, 150 ka petrol.",
    },
  });
}

export async function seedIfEmpty(prisma: PrismaClient): Promise<boolean> {
  const existingCount = await prisma.worker.count();
  if (existingCount > 0) {
    return false;
  }
  await seedData(prisma);
  return true;
}

export async function resetAndSeed(prisma: PrismaClient): Promise<void> {
  await prisma.attachment.deleteMany();
  await prisma.workLog.deleteMany();
  await prisma.invoice.deleteMany();
  await prisma.employer.deleteMany();
  await prisma.worker.deleteMany();
  await seedData(prisma);
}

// Run when invoked directly as CLI script (`npx tsx prisma/seed.ts` or `node prisma/seed.cjs`)
const isCliRun =
  typeof require !== "undefined" &&
  typeof module !== "undefined" &&
  require.main === module;

const isEsmCliRun =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  (process.argv[1]?.endsWith("seed.ts") || process.argv[1]?.endsWith("seed.cjs"));

if (isCliRun || isEsmCliRun) {
  const prisma = getPrisma();
  const forceReset = process.argv.includes("--reset");
  (async () => {
    await prisma.$queryRawUnsafe("PRAGMA busy_timeout = 5000;");
    await prisma.$executeRawUnsafe("PRAGMA foreign_keys = ON;");
    if (forceReset) {
      await resetAndSeed(prisma);
      console.log("KaamKatha DB reset and seeded (4 personas, 16 work logs).");
    } else {
      const seeded = await seedIfEmpty(prisma);
      console.log(
        seeded
          ? "KaamKatha DB seeded (4 personas, 16 work logs)."
          : "KaamKatha DB already populated; skipped seed.",
      );
    }
  })()
    .catch((err) => {
      console.error("Seed error:", err);
      process.exit(1);
    })
    .finally(() => prisma.$disconnect());
}
