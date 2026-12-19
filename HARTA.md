# Harta e produktit

Harta e produktit e BuildMaster bazohet në nevojat e përmendura në tri intervistat. Fushëveprimi fillestar mbahet i kufizuar dhe i realizueshëm për një projekt universitar të aplikacionit mobil.

## MVP-ja

1. **Përcjellja ditore e progresit të ndërtimit** – shfaqja e gjendjes së projektit dhe e ndryshimeve të raportuara.
2. **Raportimi i aktiviteteve ditore** – regjistrimi i punëve të kryera në kantier.
3. **Fotografitë në raportet e punimeve** – bashkëngjitja e fotografive si evidencë vizuale.
4. **Historiku i progresit** – qasja në përditësimet e mëparshme të projektit.
5. **Pasqyra e shpenzimeve të projektit** – regjistrimi dhe shikimi i shpenzimeve, përfshirë ato të paplanifikuara.

Këto pika paraqesin fushëveprimin e synuar të MVP-së; jo të gjitha janë përfunduar. Aplikacioni lexon projektet nga Supabase dhe përfshin raportet ditore me përshkrim pune, progres, çështje/vonesa dhe fotografi. Shpenzimet regjistrohen në regjistër të veçantë me përfitues, arsye, kategori, foto të faturës dhe shqyrtim. Migrimi `supabase/migrations/20261214200000_project_expense_ledger.sql` varet nga migrimi i kompanive dhe migrimet paraprake të raporteve/bucket-it; zbatohet në databazën e synuar para përdorimit. Raportet e eksportueshme mbeten të planifikuara.

## Funksionalitete të planifikuara për versionet e ardhshme

- Gjenerimi i përshkrimeve të raporteve me ndihmën e inteligjencës artificiale.
- Përgatitja automatike e raporteve javore, mujore dhe vjetore të kantierit.
- Raporte financiare të detajuara dhe analiza të avancuara të shpenzimeve.

Këto funksionalitete nuk përfshihen në MVP-në fillestare dhe nuk paraqiten si të implementuara.
