-- 어디에서도 쓰지 않는 것을 처음 확인한 때. 쓰는 중이거나 아직 확인하지 않았으면 비어 있다.
alter table private.asset add column unused timestamptz;
