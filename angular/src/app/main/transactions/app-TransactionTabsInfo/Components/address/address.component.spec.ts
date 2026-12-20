import { of, Subject, Subscription, throwError } from 'rxjs';
import { AddressComponent } from './address.component';
import { TransactionCartoccordionTabs } from '../../../enums/TransactionCartoccordionTabs';

describe('AddressComponent account address selection', () => {
  let component: any;
  let companyAddresses: jasmine.Spy;
  let accountAddresses: jasmine.Spy;

  beforeEach(() => {
    component = Object.create(AddressComponent.prototype);
    companyAddresses = jasmine.createSpy('getCompanyAddresses');
    accountAddresses = jasmine.createSpy('getAllAccountAddresses');
    component._AppTransactionServiceProxy = {
      getCompanyAddresses: companyAddresses,
      getCompanyDefaultAddresses: () => of([])
    };
    component._accountsServiceProxy = { getAllAccountAddresses: accountAddresses };
    component.addressRequests = new Subscription();
    component.subscriptions = [];
    component.currentTab = TransactionCartoccordionTabs.ShippingInfo;
    component.shipInfoIndex = 2;
    component.companySsin = 'company';
    component.appTransactionsForViewDto = { appTransactionContacts: [] };
    component.savedAddressesList = [];
    component.refSavedAddressesList = [];
    component.showMainSpinner = () => {};
    component.hideMainSpinner = () => {};
  });

  it('lists only current account addresses when Change is opened again', () => {
    const removed = { id: 1, addressLine1: 'Old address' };
    const valid = { id: 2, addressLine1: 'Current address' };
    component.selectedAddressDetails = removed;
    companyAddresses.and.returnValues(of([removed, valid]), of([valid]));

    component.showAddressList();
    component.showAddressList();

    expect(companyAddresses).toHaveBeenCalledTimes(2);
    expect(component.savedAddressesList).toEqual([valid]);
    expect(component.refSavedAddressesList).toEqual([valid]);
    expect(component.selectedAddressIndex).toBeNull();
    expect(component.showAddList).toBe(true);
  });

  it('excludes deleted addresses in Billing Change mode as well', () => {
    component.currentTab = TransactionCartoccordionTabs.BillingInfo;
    component.billingIndexInfo = 1;
    component.selectedAddressDetails = { id: 1, addressLine1: 'Deleted' };
    companyAddresses.and.returnValue(of([{ id: 2, addressLine1: 'Valid' }]));

    component.showAddressList();

    expect(component.savedAddressesList.map((a: any) => a.id)).toEqual([2]);
    expect(component.selectedAddressIndex).toBeNull();
  });

  it('reloads by account ID when the company SSIN is unavailable', () => {
    component.companySsin = null;
    component.contactId = 42;
    component.selectedAddressDetails = { id: 1, addressLine1: 'Deleted' };
    accountAddresses.and.returnValue(of([{ id: 2, addressLine1: 'Valid' }]));

    component.showAddressList();

    expect(accountAddresses).toHaveBeenCalledWith(42);
    expect(component.savedAddressesList.map((a: any) => a.id)).toEqual([2]);
  });

  it('does not restore a transaction snapshot as an account option on load', () => {
    component.appTransactionsForViewDto.appTransactionContacts = [
      { contactRole: component.getCurrentRole(), contactAddressDetail: { id: 1, countryCode: 'US' } }
    ];
    companyAddresses.and.returnValue(of([{ id: 2, addressLine1: 'Valid' }]));

    component.getAddressList('company');

    expect(component.savedAddressesList.map((a: any) => a.id)).toEqual([2]);
    expect(component.showAddList).not.toBe(true);
  });

  it('ignores an older response after a newer request', () => {
    const oldRequest = new Subject<any[]>();
    companyAddresses.and.returnValues(oldRequest, of([{ id: 2 }]));
    component.showAddressList();
    component.showAddressList();
    oldRequest.next([{ id: 1 }]);

    expect(component.savedAddressesList.map((a: any) => a.id)).toEqual([2]);
  });

  it('clears previous options if the refresh fails', () => {
    component.savedAddressesList = [{ id: 1 }];
    companyAddresses.and.returnValue(throwError(() => new Error('Unavailable')));

    component.showAddressList();

    expect(component.savedAddressesList).toEqual([]);
    expect(component.refSavedAddressesList).toEqual([]);
  });
});
