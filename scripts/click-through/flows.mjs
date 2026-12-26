import { signIn, sleep } from './app.mjs';
const ok = (x, what) => { if (!x) throw new Error('NOT OK: ' + what); };
export const flows = {
  async family(a) {
    await signIn(a);
    await a.see('See a doctor');
    await a.see(/Leave home at \d+:\d\d [AP]M/);
    await a.tap(/^Leave home at/);
    await a.see('Your number'); await a.see('Before you');
    ok(/visit\/visit-tonight/.test(a.path()), 'on the visit page');
    const before = () => Number(/(\d+)\s*\n\s*Before you/.exec(a.text())[1]);
    const b0 = before();
    ok(b0 === 10 || b0 === 9, 'ten people before number 14, got ' + b0);
    await a.see(/The doctor came at .* Each person takes about \d+ minutes/);
    await a.see(/Waiting at home saves you about/);
    await a.tap('45 min'); await a.see(/Leave home/);
    await a.fill('Questions for the doctor', 'New question?'); await a.tap('Save questions'); await a.gone('Save questions');
    ok(a.all('textarea').some((t) => t.value === 'New question?'), 'question kept');
    await sleep(9500); ok(before() < b0, 'the line moves');
    await a.see('Leave home now', 70000);
    await a.tap('I’m at the clinic'); await a.see(/Your turn: about|You are next/);
    await a.see('It is your turn', 90000); await a.see('Visit finished', 30000);
    await a.tap('Write it down'); await a.see('You wanted to ask');
    await a.fill('Advice', 'Less salt'); await a.tap('2 weeks'); await a.see(/Next visit around/);
    await a.tap('Save for the family'); await a.see('Ask the patient first, then tick the box.');
    await a.tap(/agrees that this is written down/); await a.tap('Save for the family');
    await a.see('What the doctor said'); await a.see('Less salt'); await a.see('Take a number for the next visit');
    await a.tap('Take a number for the next visit'); await a.see('Take a number'); await a.see('Dr. Malini Sample');
  },
  async book(a) {
    await signIn(a);
    await a.tap('See all doctors'); await a.see('Doctors with their own clinics'); await a.see('Sample doctors');
    ok(!/Farah/.test(a.text()), 'the unchecked doctor is not listed');
    await a.tap('Heart'); await a.gone('Dr. Nuwan Sample'); await a.see('Dr. Ravi Sample');
    await a.tap(/^Dr\. Ravi Sample/); await a.see('All numbers are taken'); await a.see('SLMC number DEMO-102');
    await a.see('4 numbers left');
    await a.tap(/Sample Hill Clinic, Number 12/); await a.see('Take number 12');
    await a.tap('Take number 12'); await a.see(/Add a first name/); await a.see('Tick the box to share these details with the clinic.');
    await a.tap('Uncle'); await a.tap(/^Share the name, age/); await a.tap('Take number 12');
    await a.see('Number 12 is yours'); await a.see(/On the day you see here when to leave home/); await a.see('Pay Rs. 2,500 at the clinic. There is nothing to pay now.');
    await a.tap('Find someone to go along'); await a.see('Someone to go with Uncle');
    await a.tap('Ask carers near the clinic'); await a.see('Add the address, so the carer you choose can find it.');
    await a.fill('Address and landmark', '12 Example Road'); await a.fill('Rate per hour (optional)', '600'); await a.see('About Rs. 2,400 in all, paid to the carer directly.');
    await a.tap(/^Share the age and these notes/); await a.tap('Ask carers near the clinic');
    await a.see('Your request'); await a.see(/Clinic \/ channelling escort/);
    // Carers in the demo answer after a few seconds. Choosing one books them for this visit.
    await a.tap(/^Choose (Nimali|Ruwan)/); await a.tap('Choose'); await a.see('Confirmed');
    await a.tap(/^The doctor visit/); await a.see('Goes along');
  },
  async cancel(a) {
    await signIn(a);
    await a.tap(/^.*number 22/); await a.see('Dr. Kamal Sample');
    await a.tap('Cancel this visit'); await a.see('It is only removed here. Cancel it with the hospital too.'); await a.tap('Cancel visit');
    await a.see('This visit is cancelled'); await a.tap('See a doctor');
    await a.tap(/^I already have a number/); await a.see('It stays booked where you booked it');
    await a.tap('Add this visit'); await a.see('Add the hospital or clinic.'); await a.see('Pick the time the session starts.');
    await a.fill('Doctor', 'Dr. Test'); await a.fill('Hospital or clinic', 'Test Hospital'); await a.tap(/^District/); await a.tap('Kandy');
    await a.tap('Tomorrow'); await a.tap('5:30 PM'); await a.fill('Your number', '7'); await a.fill('Who is seeing the doctor?', 'Nangi'); await a.tap(/^Keep these details/);
    await a.tap('Add this visit'); await a.see('Added to your visits'); await a.see('Nangi');
  },
  async carer(a) {
    await signIn(a, 'As a carer');
    await a.see('Bookings'); await a.tap('Bookings'); await a.tap(/Dilani.*Rs|.*Dilani Wickramasinghe.*Patient attendant.*/); 
    await a.see('The doctor visit'); await a.tap(/^The doctor visit/); await a.see('Is it safe to drive again?').catch(() => {});
    ok(a.all('textarea').some((t) => /drive again/.test(t.value)), 'the questions show');
    ok(!/Cancel this visit/.test(a.text()), 'a carer cannot cancel');
    await a.fill('The number that is inside now', '9'); await a.tap('Update'); await a.see(/9\s*\n\s*Inside now/); await a.see(/3\s*\n\s*Before you/);
  },
  async desk(a) {
    await signIn(a);
    await a.tap('Profile'); await a.tap(/^For doctors: my clinic/); await a.see('Run your clinic from a phone');
    await a.tap('Open a sample clinic'); await a.see('Dr. Demo Sample'); await a.see('6 of 25 numbers taken');
    await a.tap(/My Sample Clinic · 6 of 25/); await a.see('The doctor is not here yet.');
    await a.tap('30 min late'); await a.tap('The doctor is here'); await a.tap('Call number 1'); await a.see('Number 1 is inside');
    await a.tap('Number 2 is not here'); await a.see('Not here when called'); await a.tap('Next: number 3'); await a.see('Number 3 is inside');
    await a.tap('Put number 2 back in line'); await a.see('Next: number 2');
    await a.fill('Someone walked in', 'Sunil'); await a.tap('Give a number'); await a.see('Sunil');
    await a.tap('End this session'); await a.see('5 people are still in line. They are marked as not seen.'); await a.tap('End session');
    await a.see('Sessions'); await a.tap('Add a session'); await a.see('When are you there?'); await a.tap('4 weeks'); await a.tap('Add 4 sessions'); await a.see('Sessions');
    await a.tap('Add a clinic'); await a.fill('Name of the clinic', 'Second Clinic'); await a.fill('Address and landmark', '2 Road'); await a.tap('Kandy'); await a.tap('Add this clinic'); await a.see('Second Clinic');
  },
  async join(a) {
    await signIn(a); await a.tap('Profile'); await a.tap(/^For doctors: my clinic/); await a.tap('List my clinic'); await a.see('About you');
    await a.tap('Send for checking'); await a.see('Enter your SLMC registration number.');
    await a.fill('SLMC registration number', 'X-9'); await a.tap('Family doctor'); await a.tap('Send for checking'); await a.see('Your clinic');
    await a.fill('Name of the clinic', 'New Clinic'); await a.fill('Address and landmark', '2 Road'); await a.tap('Galle'); await a.tap('Add this clinic'); await a.see('We are checking your SLMC number');
  },
  async reviewer(a) {
    await signIn(a, 'As a reviewer'); await a.see('Doctors to check (1)'); await a.tap(/^Dr\. Farah Sample/); await a.see('DEMO-105');
    await a.tap('Approve'); await a.see('Look the doctor up in the SLMC register first, then tick the box.'); await a.tap(/^The number, name and current/); await a.tap('Approve');
    await a.gone('Doctors to check');
  },
};
