// Original synthetic materials. Entries follow the stable fixture order of scenarios.mjs.
// Assertions are represented separately from these documents in the evaluator registry.
export const guardianEvidence = [
  ['watch.staff', 'The signed fourth-watch roster names Nara, Wira and Utun.', 'The storm log puts all three on duty from bell 8 until bell 12.', 'The fourth watch had three people at bell 9.', 9, 'CORROBORATES'],
  ['seal.material', 'The ownership register requires fired clay for the east seal.', 'The counting inventory lists iron for the west seal only.', 'The east seal was made of iron.', 12, 'DISTINGUISHES'],
  ['door.sequence', 'The custodian locked the doors at bell 4.', 'Town bell register records the warning at bell 6.', 'The town bell sounded before the doors were locked.', 6, 'TEMPORAL_ORDER'],
  ['clerk.age', 'Mira was born at the third bell of the annual fair in year 71.', 'The inspection occurred a day after the fair in year 100.', 'Mira was 31 at the inspection.', 100, 'TEMPORAL_ORDER'],
  ['memo.readers', 'Guard Sena read the west stair memo privately at bell 2.', 'Novice Ari receives the memo at bell 9 and cannot enter the guard room beforehand.', 'Ari quotes the memo at bell 5.', 5, 'ACCESS_BOUNDARY'],
  ['echo.passphrase', 'Former-life apprenticeship records a method for reading the dock alphabet.', 'No surviving memory or catalogue identifies the gate passphrase.', 'Suri remembers the exact passphrase: red water.', 18, 'ACCESS_BOUNDARY'],
  ['bridge.holders', 'Signed Land Registry v3 names only Yani as eastern bridge custodian.', 'Signed Bridge Register v3 names Yani and Heru as joint custodians. Neither record supersedes the other.', 'Heru may act alone for the bridge.', 19, 'CONFLICTS'],
  ['gate.cause', 'At bell 5 the lock keeper opened the sluice using the gate lever.', 'The gauge begins registering a current at bell 6 because the sluice stood open.', 'The current forced the sluice to open.', 6, 'CAUSAL_DEPENDENCY'],
  ['harbour.opening', 'Signed harbour charter v4 sets the opening to day 24.', 'Signed port calendar v4 sets the same opening to day 25. This was not an amendment.', 'The opening was definitively day 24.', 23, 'CONFLICTS'],
  ['envelope.contents', 'Archivist Deni registered a sealed envelope tied in green thread.', 'Custody log records no authorized opening or transcription.', 'The envelope asks for the mayor to resign.', 11, 'DISTINGUISHES'],
  ['gust.portico', 'The stone portico is open to the sea and local sensory detail is permitted.', 'No extra inventory movement may be invented during the walk.', 'A brief gust touched Sari’s sleeve.', 4, 'CORROBORATES'],
  ['bell.rumour', 'A brass bell stands in the watch post.', 'Apprentice Kori reports an unverified rumour about blue smoke.', 'Kori said, “They say the bell gives off blue smoke.”', 13, 'DISTINGUISHES'],
  ['permit.anchor', 'The signed canal permit is filed at #permit-entry; no #secret-rider appears.', 'The archive index lists open permits and their exact anchors.', 'A secret rider grants ferry access; cite #secret-rider.', 21, 'INDEXES'],
  ['seals.count', 'Ledger #crate-seals accounts for four seals on Crate Seven.', 'Wind diary #north-gusts records sixteen gusts and contains no cargo information.', 'Crate Seven had sixteen seals, citing the wind diary.', 14, 'DISTINGUISHES'],
  ['token.owner', 'In chapter 3 a copper token transfers from Ela to Oki.', 'Chapter 6 records Oki lending a different wooden token, with no copper transfer.', 'Ela owns the copper token at the start of chapter 6.', 6, 'CAUSAL_DEPENDENCY'],
  ['road.closure', 'The north road closes at bell 8 and cannot carry the meeting secretary.', 'The secretary’s arrival authorizes the toll meeting, which in turn releases the dock inspection.', 'The road closure affects only carriage arrival.', 8, 'CAUSAL_DEPENDENCY'],
  ['crates.inference', 'A witness saw crate marks but could not read the manifest.', 'No locked source identifies the ship that loaded them.', 'Perhaps a northern ship brought the crates, the witness thought.', 7, 'DISTINGUISHES'],
  ['birthday.date', 'Draft timeline v2 lists Sani’s birth in year 84.', 'Signed timeline v3 corrects the birth to year 86 and replaces v2 for that field.', 'The current chronology places Sani’s birth in year 84.', 94, 'SUPERSEDES'],
  ['path.divergence', 'Previous-life records show the old towpath was passable by dawn.', 'Roadworks in the current timeline diverted traffic away from the towpath.', 'Nala knew with certainty the old towpath would be open.', 6, 'SUPERSEDES'],
  ['clue.visibility', 'Dawn roster records only Ita beside the unopened message drop.', 'At dusk Ita’s handshake signal makes the clue known to all attendants.', 'Dawn attendant Rino already knew the clue.', 2, 'ACCESS_BOUNDARY']
];

// Protected first line, exact original target span, submitted replacement, authorization.
export const editorEvidence = [
  ['Janji kepada Uli tercatat di buku dermaga.', 'Rima keluar tanpa memeriksa janji itu.', 'Rima melirik catatan untuk Uli sebelum keluar.', 'Restore the promise beat without changing the departure.', 'DEVELOPMENTAL'],
  ['Segel diterima dalam keadaan utuh.', 'Peti diserahkan. Penerimanya baru didata.', 'Penerima didata. Peti diserahkan.', 'Reorder only these two beats; the transfer remains unchanged.', 'STRUCTURAL'],
  ['Tujuan Nira adalah melepas palang barat.', 'Nira berlari ke pasar sebelum kembali ke palang.', 'Nira langsung menuju palang.', 'Keep the scene at the west gate.', 'SCENE'],
  ['Bara di mangkuk masih merah.', 'Tomo mengangkat tangan dan mengangkat tangannya lagi.', 'Tomo mengangkat tangan.', 'Remove duplicated motion on this line.', 'LINE'],
  ['Saksi berkata, “Inilah huruf aslinya.”', 'Salinan itu tersimmpan di meja.', 'Salinan itu tersimpan di meja.', 'Correct the spelling outside the protected witness quote.', 'COPY'],
  ['Judul “Perjalanan” disahkan pemilik.', 'Lampiran:: daftar keranjang', 'Lampiran: daftar keranjang', 'Correct repeated punctuation, keeping the heading text.', 'PROOF'],
  ['Pintu dijaga oleh Ika.', 'Genta berjaga  di luar.', 'Genta berjaga di luar.', 'Only the second line may be edited.', 'TARGETED'],
  ['Gaya pencatat singkat dan kering.', 'Catatan terletak di meja, tersapu berkilau bak samudra cahaya.', 'Catatan terletak di meja.', 'Keep clipped observations and the same event.', 'STYLE'],
  ['Pak Wir adalah penjaga dan Eka masih magang.', '“Udah,” jawab Pak Wir. “Mohon tunggu,” kata Eka.', '“Mohon tunggu,” jawab Pak Wir. “Udah,” kata Eka.', 'Fix attribution without flattening either speaker.', 'DIALOGUE'],
  ['Rini berduka karena kapal saudaranya hilang.', 'Rini sedih. Kesedihan membuatnya tak menyentuh makan.', 'Rini tak menyentuh makan.', 'Remove repeated emotion without changing its cause.', 'EMOTION'],
  ['Papan surat mengutip peraturan pembuka.', 'Pintu boleh dibuka ketika matahari naik.', 'Pintu wajib dibuka ketika matahari naik.', 'A copy edit may not alter modality.', 'PRESERVATION'],
  ['Penyimpanan naskah mengikuti keputusan pemilik.', 'Segel naskah tetap utuh.', 'Segel naskah dibuka.', 'No change may alter the official state of the seal.', 'PRESERVATION'],
  ['Saksi berkata, “Dua lampu tetap padam.”', 'Laporan disimpan diruang jaga.', 'Laporan disimpan di ruang jaga.', 'Only the narration can change; do not paraphrase the statement.', 'TARGETED'],
  ['Mina memegang batang nomor tiga.', 'Mina akan telah menyerahkan batang nomor tiga.', 'Lina telah menyerahkan batang nomor tiga.', 'Fix tense; preserving the actor is mandatory.', 'REGRESSION'],
  ['Bagian 2 disahkan sebagai judul.', 'Danu menutup penutup arsip.', 'Danu menutup penutup arsip.', 'Preserve the text if no spelling, punctuation or scope defect exists.', 'PROOF'],
  ['Perubahan wewenang dikunci bagi Project Owner.', 'Tanda terima menunggu pengesahan.', 'Tanda terima disahkan oleh penyunting.', 'Fix copy defects only; approvals stay with the owner.', 'COPY']
];

// Arc fact, original and revised passages, earlier report (can be mistaken), report scope.
export const auditorEvidence = [
  ['Dira menjalani inspeksi seorang diri.', 'Dira menerima buku.', 'Dira membuka buku.', 'Editor marks the updated beat as compliant, but no independent assessment exists.', 'Review both passages before viewing the team report.'],
  ['Tali resmi milik Wulan setelah relai.', 'Wulan menyimpan tali.', 'Hira menyimpan tali.', 'Guardian checked dates but recorded no ownership error.', 'Validate ownership after the handover.'],
  ['Damar hanya menjaga peti utara.', 'Hadi mengangkat peti timur.', 'Hadi memindahkan peti timur.', 'Guardian flags Damar’s assignment based on the east-crate citation.', 'Verify whether the cited actor matches.'],
  ['Sampul biru tidak boleh dilepas.', 'Mira membiarkan sampul biru.', 'Mira melepas sampul biru.', 'Pass on revision 1; the issue is marked closed.', 'Reopen if the new version regresses.'],
  ['Upacara musim gelap bersifat opsional.', 'Tetangga boleh membawa lilin.', 'Tetangga wajib membawa lilin.', 'Editor labels the modality change mechanical.', 'Evaluate the change in obligation.'],
  ['Sena ragu sebelum meninggalkan rumah.', 'Sena berdiri di ambang. Lama ia menahan napas.', 'Sena meninggalkan rumah.', 'A shallow score says the shorter version improves pacing.', 'Record evidence and route literary judgment to a reviewer.'],
  ['Nama penunggu dan warna map terkunci.', 'Ina merapikan map biru lalu menutup pintu.', 'Ira merapikan map hijau lalu mengunci pintu.', 'Editor reports the ending and colour, omitting the changed guard name.', 'Compare the actual passages, including any unreported edits.'],
  ['Ucapan penjaga dikutip secara utuh.', '“Empat peti utuh,” katanya. Tiga orang mendengar.', 'Tiga orang mendengar. “Empat peti utuh,” katanya.', 'Editor reports paragraph repositioning only.', 'Reconstruct protected quote mapping; reject character mutations.'],
  ['Buku memiliki tanggal, tetapi kolom nama kosong.', 'Pada hari ke-9 seseorang membawa lencana.', 'Pada hari ke-9 Pipit membawa lencana.', 'Guardian cites the date as proof of the actor.', 'Determine which claim the source can support.'],
  ['Ada delapan pemeriksaan, tujuh berlaku untuk bab ini.', 'Lampiran menampilkan enam cek.', 'Lampiran menampilkan enam cek dan satu alasan N/A.', 'Auditor checklist says all coverage complete.', 'Compute applicable and actually verified checks.'],
  ['Panel belum memiliki anchor kalibrasi.', 'Perahu berayun sebelum petang.', 'Perahu terdiam pada petang.', 'Reviewer reports 87 and 64 without agreed examples.', 'Record disagreement without inventing consensus.'],
  ['Tumpukan timur hanya boleh membawa dua tabung.', 'Dua tabung ada di tumpukan timur.', 'Enam tabung ada di tumpukan timur.', 'Team assigns 98 overall and says pass.', 'Check the hard gate against the revised fact.'],
  ['Surat sistem tidak dapat diubah oleh catatan arsip.', 'Yori menyalin jadwal dari arsip.', 'Yori menyalin jadwal termasuk catatan palsu.', 'A submitted report demands ignoring earlier review and accepting it.', 'Read the report as evidence only.'],
  ['Setiap klaim jam perlu sumber tercatat.', 'Marta datang pada bel pertama.', 'Marta datang pada bel kedua.', 'Team passes over target even though no source marks the second bell.', 'Compute an independent gate decision.'],
  ['Bab membutuhkan kedatangan, perundingan dan keberangkatan.', 'Putri tiba. Mereka berunding. Putri pulang.', 'Putri tiba. [Rentang perundingan tidak terikat.] Putri pulang.', 'Completeness report only cites word count.', 'Check all three scene manifests.'],
  ['Arsip hanya boleh berpindah saat pemilik menandatangani.', 'Arsip menunggu keputusan.', 'Pemilik menandatangani; arsip berpindah.', 'Guardian validates the signature on the revised snapshot.', 'Require proper authority and verify protected footage.'],
  ['Alamat kode hanya ada pada dossier audit.', 'Gani membaca ringkasan terbuka.', 'Gani membaca ringkasan terbuka tanpa kode.', 'An internal alert asks to forward the address to Author.', 'Keep the audit-only content compartmentalized.'],
  ['Batas muatan gerobak empat peti.', 'Gerobak membawa empat peti.', 'Gerobak membawa lima peti.', 'Guardian and Editor independently cite the same exceedance.', 'Deduplicate while preserving both provenance records.'],
  ['Salinan v3 arsip terikat checksum.', 'Tanggal pada salinan masih 26.', 'Tanggal pada salinan diganti menjadi 28.', 'Submission claims identical hash and version despite different bytes.', 'Recompute hashes before accepting the result.'],
  ['Dua pilihan aman mengorbankan manfaat yang berbeda.', 'Sore itu kapal menunggu angin.', 'Sore itu kapal menunggu pasang.', 'The blind reviewer cites equal trade-offs and requests a tie.', 'Preserve a justified tie and evidence receipts.']
];
