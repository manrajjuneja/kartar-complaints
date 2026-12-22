-- ---------------------------------------------------------------------------
-- 009 Strip residual MTR/MTS length text from product names
--
-- Name-only updates. Does not deactivate products or rebuild product_sizes.
-- Pair with updated product-catalog.json for future seed:products runs.
-- ---------------------------------------------------------------------------

UPDATE products SET name = 'KARTAR (CP) FIRE HOSE PIPE AS PER IS:8423 ISI MARKED WITH GM COUPLING' WHERE code = 'K909-CG30';
UPDATE products SET name = 'KARTAR (CP) FIRE HOSE PIPE AS PER IS:8423 ISI MARKED WITH SS COUPLING' WHERE code = 'K909-CS30';
UPDATE products SET name = 'Kartar Rrl Fire Hose (Type A) Isi Marked With Gm Coupling & Copper Binding' WHERE code = 'K909-R15G';
UPDATE products SET name = 'Kartar Rrl Fire Hose (Type A) Isi Marked With Ss Coupling & Ss Binding' WHERE code = 'K909-R15S';
UPDATE products SET name = 'KARTAR RRL FIRE HOSE (TYPE 1) ISI MARKED WITH GM COUPLING & COPPER BINDING' WHERE code = 'K909-R20G';
UPDATE products SET name = 'Kartar Rrl Fire Hose (Type A) Isi Marked With Gm Coupling & Copper Binding' WHERE code = 'K909-R30G';
UPDATE products SET name = 'Kartar Rrl Fire Hose (Type A) Isi Marked With Ss Coupling & Ss Binding' WHERE code = 'K909-R30S';
UPDATE products SET name = 'KARTAR RRL HOSE PIPE WITH GM COUPLING & COPPER BINDING (TYPE-2)' WHERE code = 'K909-RT-2.15G';
UPDATE products SET name = 'KARTAR RRL HOSE PIPE WITH SS COUPLING & SS BINDING (TYPE-2)' WHERE code = 'K909-RT-2.15S';
UPDATE products SET name = 'KARTAR RRL HOSE PIPE WITH GM COUPLING & COPPER BINDING (TYPE-2)' WHERE code = 'K909-RT-2.30G';
UPDATE products SET name = 'KARTAR RRL HOSE PIPE WITH SS COUPLING & SS BINDING (TYPE-2)' WHERE code = 'K909-RT-2.30S';
UPDATE products SET name = 'KARTAR RRL HOSE PIPE WITH GM COUPLING & GM BINDING (TYPE-3)' WHERE code = 'K909-RT-3.15G';
UPDATE products SET name = 'KARTAR RRL HOSE PIPE WITH SS COUPLING & SS BINDING (TYPE-3)' WHERE code = 'K909-RT-3.15S';
UPDATE products SET name = 'KARTAR RRL HOSE PIPE WITH GM COUPLING & GM BINDING (TYPE-3)' WHERE code = 'K909-RT-3.30G';
UPDATE products SET name = 'KARTAR RRL HOSE PIPE WITH SS COUPLING & SS BINDING (TYPE-3)' WHERE code = 'K909-RT-3.30S';
UPDATE products SET name = 'KARTAR MS HOSE REEL DRUM SWINGING TYPE (WALL MOUNTABLE) WITH THERMO PLASTIC HOSE AS PER IS:12585 ISI MARKED & 3/4" SHUT OFF NOZZLE (MALAYSIAN TYPE)' WHERE code = 'K912M-36MTR';
UPDATE products SET name = 'KARTAR MS HOSE REEL DRUM SWINGING TYPE (WALL MOUNTABLE) WITH THERMO PLASTIC HOSE AS PER IS: 12585 ISI MARKED & 3/4" SHUT OFF NOZZLE (MALAYSIAN TYPE)' WHERE code = 'K912M-40MTR';
UPDATE products SET name = 'KARTAR THERMO PLASTIC HOSE (TYPE I) AS PER IS:12585 ISI MARKED' WHERE code = 'K913-H20(I)';
UPDATE products SET name = 'KARTAR THERMO PLASTIC HOSE (TYPE II) AS PER IS:12585 ISI MARKED' WHERE code = 'K913-H20(II)';
UPDATE products SET name = 'Kartar Thermo Plastic Hose As Per Is:12585 Isi Marked' WHERE code = 'K913-H25';
UPDATE products SET name = 'Kartar Rubber Hose (Black) As Per Is:444 Isi Marked (W/O Nozzle)' WHERE code = 'K913-R20';
UPDATE products SET name = 'Kartar Ms Hose Box Double Door (For Two Hoses)' WHERE code = 'K918-D';
UPDATE products SET name = 'Kartar Ms Hose Box Single Door (For One Hose)' WHERE code = 'K918-S1';
UPDATE products SET name = 'Kartar Ms Hose Box Single Door (For One Hose)' WHERE code = 'K918-S2';
UPDATE products SET name = 'KARTAR FRP HOSE BOX DOUBLE DOOR (FOR TWO HOSES)' WHERE code = 'K918D-FRP';
UPDATE products SET name = 'KARTAR FRP HOSE BOX SINGLE DOOR' WHERE code = 'K918F-S15';
UPDATE products SET name = 'KARTAR FRP HOSE BOX SINGLE DOOR' WHERE code = 'K918F-S30';
UPDATE products SET name = 'KARTAR FIRE HOSE REEL DRUM SWINGING TYPE WITH RUBBER HOSE IS:444 ALONG WITH CONNECTING PIPE' WHERE code = 'KSPL.535';
