window.reportData = {
  villageOrder: [
    "Ambengan", "Pegayaman", "Gitgit", "Tegallinggah", "Panji", "Sukasada",
    "Wanagiri", "Selat", "Kayu Putih", "Padang Bulia", "Pancasari", "Silangjana",
    "Panji Anom", "Pegadungan", "Sambangan"
  ],
  villageCodeByVillage: {
    Ambengan: "B", Pegayaman: "B1", Gitgit: "B2", Tegallinggah: "B3",
    Panji: "B4", Sukasada: "B5", Wanagiri: "B6", Selat: "B7",
    "Kayu Putih": "B8", "Padang Bulia": "B9", Pancasari: "B10",
    Silangjana: "B11", "Panji Anom": "B12", Pegadungan: "B13", Sambangan: "B14"
  },
  villageReportNumberByVillage: {
    Ambengan: 1, Pegayaman: 2, Gitgit: 3, Tegallinggah: 4, Panji: 5,
    Sukasada: 6, Wanagiri: 7, Selat: 8, "Kayu Putih": 9, "Padang Bulia": 10,
    Pancasari: 11, Silangjana: 12, "Panji Anom": 13, Pegadungan: 14, Sambangan: 15
  },
  desaList: [
    "Ambengan", "Pegayaman", "Gitgit", "Tegallinggah", "Panji", "Sukasada",
    "Wanagiri", "Selat", "Kayu Putih", "Padang Bulia", "Pancasari", "Silangjana",
    "Panji Anom", "Pegadungan", "Sambangan"
  ],
  kelurahanList: ["Sukasada"],
  babinsaByVillage: {
    Gitgit: { name: "Putu Agus Semaredana", rank: "Koptu", nrp: "31050476370584" },
    Wanagiri: { name: "Made Suradnya", rank: "Peltu", nrp: "21020221891282" },
    Pancasari: { name: "Ketut Serangan", rank: "Peltu", nrp: "21990160780377" },
    Selat: { name: "Jasman", rank: "Koptu", nrp: "31071130800486" },
    "Kayu Putih": { name: "Made Ariasa", rank: "Sertu", nrp: "31010733970780" },
    Silangjana: { name: "Mujiburahman", rank: "Serma", nrp: "31950281580675" },
    Ambengan: { name: "I Made Widiasa", rank: "Serma", nrp: "31960756951076" },
    Pegayaman: { name: "Satriyo", rank: "Serka", nrp: "31980544820976" },
    Pegadungan: { name: "I Nyoman Arta", rank: "Serka", nrp: "31000305130479" },
    Tegallinggah: { name: "Wahyu Hidayat", rank: "Serma", nrp: "31980669730377" },
    Panji: { name: "I Komang Karia", rank: "Pelda", nrp: "31930571420673" },
    Sambangan: { name: "Nyoman Warsa", rank: "Sertu", nrp: "31060412250685" },
    "Panji Anom": { name: "I Kadek Teges Suardana", rank: "Serma", nrp: "31950282991075" },
    "Padang Bulia": { name: "I Putu Suwidana Yasa", rank: "Serda", nrp: "31010752020182" },
    Sukasada: { name: "Nyoman Join Amitaba", rank: "Serka", nrp: "31030330190583" }
  }
};

window.inferVillageFromNarrative = function (narrative) {
  if (typeof narrative !== "string" || !narrative.trim()) return null;
  const villageNames = [...(window.reportData.villageOrder || [])];
  const alternatives = villageNames
    .sort((first, second) => second.length - first.length)
    .map((village) => village.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");
  if (!alternatives) return null;
  const pattern = new RegExp(`\\b(?:desa|kelurahan)\\s+(${alternatives})(?=$|[^\\p{L}])`, "giu");
  const matches = new Set();
  for (const match of narrative.matchAll(pattern)) {
    const village = villageNames.find((name) =>
      name.toLocaleLowerCase("id-ID") === match[1].toLocaleLowerCase("id-ID")
    );
    if (village) matches.add(village);
  }
  return matches.size === 1 ? [...matches][0] : null;
};