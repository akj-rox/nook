-- The student also has Economics SL and English SL Projects.
insert into public.subjects (id, name) values ('econ', 'Economics SL'), ('eng', 'English SL')
on conflict (id) do nothing;
