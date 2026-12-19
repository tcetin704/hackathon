# Shared analysis contract — v1

Bu bölüm Taha ve Zeynep için aynı başlangıç kontratıdır. Kodlamadan önce docs/CONTRACT.md ve shared/types.ts dosyasında ortak onayla dondurulur. Her kırıcı değişiklik v2 veya ayrı bir alan ile yapılır. TypeScript tipi frontend ve resolver sınırında doğrulanır; mock ve gerçek motor aynı çıktıyı döndürür.

### Girdi/çıktı tipi

```ts
export type EvidenceStatus = 'VERIFIED' | 'STALE' | 'MISSING' | 'CONFLICTING';
export type RiskStatus = 'SAFE_IN_MODEL' | 'POTENTIAL_OUTAGE' |
  'CONFIRMED_OUTAGE' | 'INSUFFICIENT_EVIDENCE';

export interface Evidence {
  id: string;
  title: string;
  sourceRef: string;     // Jira key, Confluence page URL/id veya synthetic:...
  observedAt: string | null;
  lastTopologyChangeAt: string | null;
  status: EvidenceStatus;
  question?: string;
  answerScenarioIds?: { yes: string[]; no: string[] };
  verificationCost?: number; // currency cinsinden varsayımsal değer
}
export interface NetworkPath {
  id: string;
  name: string;
  resourceIds: string[]; // cihaz, fiziksel segment, kanal, bina girişi/SRLG
}
export interface TopologyScenario {
  id: string;
  name: string;
  paths: NetworkPath[];
  evidenceIds: string[];
}
export interface MaintenanceJob {
  id: string;           // stabil internal ID
  issueKey: string;     // ör. CHG-101
  startMin: number;     // horizonStart'tan itibaren tam dakika
  durationMin: number;  // pozitif
  affectedResourceIds: string[];
  maxDelayMin: number;  // izinli ek gecikme, negatif olamaz
  delayCostPerMin?: number;
  sourceVersion: string;
}
export interface AnalyzeInput {
  contractVersion: '1';
  serviceId: string;
  horizonStart: string; // ISO 8601, UTC offset veya Z
  horizonMin: number;
  stepMin: number;      // demo 15; zaman önerisinin adımı
  currency: string;
  coverageComplete: boolean;
  scenarios: TopologyScenario[];
  evidence: Evidence[];
  jobs: MaintenanceJob[];
}
export interface OutageInterval {
  startMin: number;
  endMin: number;
  activeJobIds: string[];
  failedPathIds: string[];
  survivingPathIds: string[];
  witnessJobIds: string[];  // minimum kardinaliteli neden kümesi
}
export interface ScenarioResult {
  scenarioId: string;
  outageMin: number;
  outages: OutageInterval[];
}
export interface ShiftProposal {
  jobId: string;
  oldStartMin: number;
  newStartMin: number;
  delayMin: number;
  delayCost: number | null;
  verifiedScenarioIds: string[];
  modelVerified: boolean;
}
export interface VerificationQuestion {
  evidenceId: string;
  question: string;
  affectedScenarioIds: string[];
  verificationCost: number | null;
  alternativeDelayCost: number | null;
}
export interface AnalyzeResult {
  contractVersion: '1';
  status: RiskStatus;
  scenarioResults: ScenarioResult[];
  shift: ShiftProposal | null;
  question: VerificationQuestion | null;
  warnings: string[];
}
export interface AnalyzeError {
  code: 'INVALID_INPUT' | 'LIMIT_EXCEEDED' | 'UNAUTHORIZED' |
    'STALE_INPUT' | 'INTEGRATION_ERROR';
  message: string;
}

export type AnalyzeResponse =
  | { ok: true; result: AnalyzeResult }
  | { ok: false; error: AnalyzeError };
```

Taha saf `analyzeMaintenance(input: AnalyzeInput): AnalyzeResult` fonksiyonunu sunar; geçersiz input veya limit için yapılandırılmış hata/exception verir. Zeynep resolver'da bunu `AnalyzeResponse` biçimine çevirir. Arayüz `invoke('analyzeMaintenance', { input })` ile çağırır; motor yokken aynı şekli döndüren mock adapter kullanılır. Mock'tan gerçek motora geçiş tek provider değişikliği olmalıdır.

Önerilen diğer resolver sözleşmeleri:
- `getPlan()`: yetkili Jira bağlamından giriş verilerini ve kaynak sürümünü yükle.
- `analyzeMaintenance({ input })`: giriş doğrulama + motor çağrısı. Analiz simülasyondur, yazma işlemi yapmaz.
- `saveReview({ input, expectedSourceVersion, requestId })`: yetki ve kaynak sürümünü yeniden doğrula, sunucuda hesapla ve açıklamalı karar kaydını sakla.
- `createVerificationTask({ input, evidenceId, expectedSourceVersion, requestId, confirmed: true })`: güncel kritik sorudan görev oluştur, sonucu ve issueKey'i döndür. Tekrarlı çağrıyı güvenli işle.
- `publishReview({ reviewId, requestId, confirmed: true })`: yetki/sürüm kontrolü ve Confluence bağlantısı.
- `getLatestReview()`: mevcut issue/proje bağlamında izinli güncel rapor. Rovo/KVS tarafında da aynı kaynaktan oku.

Sunucu issue/proje bağlamını ve izinleri doğrular; frontend'in gönderdiği issueKey veya confirmed alanı izin kanıtı değildir. Jira'dan alınan kaynak sürümleri yazmadan hemen önce yeniden okunur. Kullanıcıya öneri ve hedef işlemi gösterip açık onay al.

### Hesap motorunun kuralları

- Aralıklar yarı açıktır: [başlangıç, bitiş). Tam sınırda biri biterken diğeri başlıyorsa çakışma yoktur.
- Bir yol, aktif bakım işlerinin hedef kaynaklarından en az birini içeriyorsa down. Bir hizmetin tüm modellenmiş yolları down ise kesinti.
- SRLG ilişkisi yolun fiziksel kaynak kimlikleriyle modellenir. İki mantıksal yolun farklı olması fiziksel bağımsızlık kanıtı değildir.
- Zaman dilimlerini iş başlangıç/bitiş sınırlarından üret; `stepMin` yalnızca saat önerisi adımıdır, kesintiyi yuvarlamak için kullanılmaz.
- Her kesinti diliminde aktif işlerin alt kümelerini artan boyutta tara. İlk minimum boyutlu küme witness; eşitlikte ID sırası. Demo sınırı eşzamanlı en fazla 8 iş, toplam 24 iş, en fazla 8 olası topoloji, 24 saat horizon. Limit aşımında sessiz yaklaşık doğruluk iddia etme.
- Her senaryo için kesinti sürelerini çakışmadan hesapla ve aralıkları ayrı göster. Aynı kaybı iki kere toplama.
- En az bir senaryoda kesinti varsa uyar. Tam ve geçerli modelde tüm senaryolar kesiliyorsa CONFIRMED_OUTAGE; bazıları kesiliyorsa POTENTIAL_OUTAGE. Model kapsamı eksikse bulunan kesinti yine gösterilir, potansiyel uyarı verilir; kesinti bulunmasa bile INSUFFICIENT_EVIDENCE. SAFE_IN_MODEL sadece kapsamı tam kabul edilen sonlu modelde hiç kesinti yoksa. Bilinmeyen durumu üretimde güvenli olarak etiketleme.
- Aday kaydırmalar: tek iş, pozitif `stepMin` katları, maxDelay ve horizon içinde, aynı süreyi koru. Her aday tüm işleri ve tüm senaryoları tekrar değerlendir. Geçerli adaylar arasında en az gecikmeyi, eşitlikte iş ID sırasını seç. Uygun aday yoksa shift=null. Eksik kapsamda bir öneri gösterilebilirse modelVerified=false; güvenli garanti değil.
- Kritik soru, cevaplandığında olası senaryoları anlamlı şekilde ayırmalı (ör. kesinti veya farklı bakım önerisi). Tanımlı kanıt ve cevap eşlemelerini kullan. Maliyetler sentetikse bunu belirt. Olasılık dağılımı yoksa "yüzde risk" uydurma; "1 of 2 modeled scenarios" olarak göster.
- Maliyet karşılaştırması, soru için tahmini doğrudan doğrulama maliyeti ile önerilen iş kaydırmasının tahmini maliyetini yan yana verir. Beklenen finansal zarar/olasılık hesabı değildir. Eksik maliyet null.

### Örnek girdi — iki olası fiziksel topoloji

Bu sentetik senaryo test için tasarlanmıştır. Dakikalar 01:00'dan itibaren; demo ekranı UTC+03:00'ı açıkça göstermeli.

```json
{
  "contractVersion": "1",
  "serviceId": "SVC-001",
  "horizonStart": "2026-12-20T01:00:00+03:00",
  "horizonMin": 240,
  "stepMin": 15,
  "currency": "TRY",
  "coverageComplete": true,
  "scenarios": [
    {
      "id": "independent",
      "name": "Independent physical routes",
      "evidenceIds": ["E-001"],
      "paths": [
        {"id":"A","name":"Route A","resourceIds":["R-A"]},
        {"id":"B","name":"Route B","resourceIds":["R-B"]},
        {"id":"C","name":"Route C","resourceIds":["R-C"]}
      ]
    },
    {
      "id": "shared-ac",
      "name": "Routes A and C share physical segments",
      "evidenceIds": ["E-001"],
      "paths": [
        {"id":"A","name":"Route A","resourceIds":["R-A","R-C"]},
        {"id":"B","name":"Route B","resourceIds":["R-B"]},
        {"id":"C","name":"Route C","resourceIds":["R-A","R-C"]}
      ]
    }
  ],
  "evidence": [{
    "id": "E-001",
    "title": "Physical route diversity attestation",
    "sourceRef": "synthetic:route-attestation",
    "observedAt": "2026-12-05T09:00:00Z",
    "lastTopologyChangeAt": "2026-12-12T09:00:00Z",
    "status": "STALE",
    "question": "Do routes A and C share the affected physical segments?",
    "answerScenarioIds": {"yes":["shared-ac"],"no":["independent"]},
    "verificationCost": 250
  }],
  "jobs": [
    {"id":"J101","issueKey":"CHG-101","startMin":0,"durationMin":60,"affectedResourceIds":["R-A"],"maxDelayMin":90,"delayCostPerMin":10,"sourceVersion":"demo-v1"},
    {"id":"J102","issueKey":"CHG-102","startMin":30,"durationMin":60,"affectedResourceIds":["R-B"],"maxDelayMin":90,"delayCostPerMin":10,"sourceVersion":"demo-v1"},
    {"id":"J103","issueKey":"CHG-103","startMin":45,"durationMin":60,"affectedResourceIds":["R-C"],"maxDelayMin":90,"delayCostPerMin":10,"sourceVersion":"demo-v1"}
  ]
}
```

`coverageComplete:true` yalnız bu kurgusal senaryoda iki olası yapının tam listelendiği varsayımıdır. Gerçek eksik envantere otomatik uygulanmaz.

### Mock output için beklenen değerler

Aşağıdaki değerler örnek için kabul beklentileridir. Bağımsız bir dakikalık referans hesapla kesinti süreleri ve en küçük kaydırmalar kontrol edilmiştir; gerçek TypeScript/Forge motorunun henüz geliştirilmediği ve test edilmediği unutulmamalıdır. UI `ScenarioResult.outages` içindeki tüm dilimleri ve witness kümesini render edebilmelidir.

- Sadece independent topoloji, üç iş: 01:45–02:00, 15 dk; witness J101 + J102 + J103. J103'ü 15 dk ötelemek yeterli. Tahmini maliyet 150 TRY.
- Sadece independent topoloji ve herhangi iki iş: kesinti 0 dk.
- shared-ac topolojide üç iş: 01:30–02:30, 60 dk; witness ilk dilimde J101 + J102, son dilimde J102 + J103. Ortadaki üçlü dilimde iki adet minimum olası küme vardır; deterministik seçim J101 + J102.
- İki topoloji birden, tüm işler: iki senaryoda da en az bir kesinti => CONFIRMED_OUTAGE (senaryo bazında süre farklı). Her ikisinde tek iş kaydırarak sıfır kesinti için J102'yi 75 dk kaydır (01:30 -> 02:45, varsayımsal 750 TRY). Doğrulama sorusu E-001, 250 TRY; cevaba göre gereken en küçük erteleme değişir.
- İki topoloji birden, yalnız J101 + J102: independent güvenli, shared-ac kesinti => POTENTIAL_OUTAGE.
- Bilinmeyen kapsam ve gösterilen senaryolarda kesinti yok: INSUFFICIENT_EVIDENCE, SAFE_IN_MODEL değil.
- Güncel ve kapsamlı kanıt A/C bağımsızlığını teyit ederse yalnız independent senaryo kalır; daha küçük kaydırma bulunur.
- Maliyet alanları veri yokken null, "0" olarak gösterilemez.

Mock UI önce bu değerlerle bütün ekranları bitirebilir. Taha gerçek fixture sonuçlarını paylaşınca types.ts ve örnek JSON ile karşılaştırılır. JSON'da Jira CHG-* anahtarları sentetiktir; canlı test sitesindeki gerçek anahtarlarla veri eşleme kullanılır.

---

Machine-readable fixtures: `forge-app/src/shared/fixtures/demo-input.json` and `demo-expected-response.json`. Warning strings are illustrative mock text; the risk status, time intervals, witness tie-breaks, shift and cost values are contract expectations. The demo expected response is a static reference, not live engine output.
