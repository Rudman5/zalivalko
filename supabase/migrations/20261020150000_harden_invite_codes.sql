-- Harder-to-guess invite codes.
--
-- 6 characters from a 32-character alphabet (~30 bits) with unlimited guesses let anyone signed
-- in brute-force their way into a random Household. Codes are now 8 characters (40 bits), stored
-- without a dash and shown grouped as XXXX-XXXX, and every existing Household gets a new one.

create or replace function private.new_invite_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- 32 characters, no 0/O or 1/I
  bytes bytea := extensions.gen_random_bytes(8);
  code text := '';
begin
  for i in 0..7 loop
    code := code || substr(alphabet, get_byte(bytes, i) % 32 + 1, 1);
  end loop;
  return code;
end
$$;
revoke execute on function private.new_invite_code() from public;

alter table public.households drop constraint households_invite_code_check;

do $$
declare
  household_id uuid;
begin
  for household_id in select id from public.households loop
    loop
      begin
        update public.households set invite_code = private.new_invite_code() where id = household_id;
        exit;
      exception when unique_violation then
        -- The invite code was taken; draw another.
      end;
    end loop;
  end loop;
end
$$;

alter table public.households
  add constraint households_invite_code_check check (invite_code ~ '^[A-HJ-NP-Z2-9]{8}$');
