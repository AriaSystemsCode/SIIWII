import { EventEmitter } from '@angular/core';
import { of } from 'rxjs';
import { ContactRoleEnum } from '@shared/service-proxies/service-proxies';
import { TransactionCartoccordionTabs } from '../../../../enums/TransactionCartoccordionTabs';
import { CreateOrAddShippingInformationComponent } from './create-or-add-shipping-information.component';

describe('Shipping verification', () => {
  let component: CreateOrAddShippingInformationComponent;

  beforeEach(() => {
    // Exercise validation independently of the component's application services.
    component = Object.create(CreateOrAddShippingInformationComponent.prototype);
    Object.assign(component, {
      currentTab: TransactionCartoccordionTabs.ShippingInfo,
      shippingInfOValid: new EventEmitter(),
      shippingValidityChange: new EventEmitter<boolean>(),
      subscriptions: [],
      appTransactionsForViewDto: {
        shipViaId: 12,
        appTransactionContacts: [
          { contactRole: ContactRoleEnum.ShipFromContact, companyName: 'Seller', branchName: 'Branch', contactAddressCode: 'FROM', contactAddressLine1: '1 Main' },
          { contactRole: ContactRoleEnum.ShipToContact, companyName: 'Buyer', contactAddressCode: 'TO', contactAddressLine1: '2 Main' }
        ]
      }
    });
  });

  it('initializes both addresses from the order when the tab opens', () => {
    spyOn(component, 'loadShipViaList');
    component.ngOnChanges({});
    expect(component.enableSAveShipFrom).toBeTrue();
    expect(component.enableSAveShipTo).toBeTrue();
    const changed = jasmine.createSpy('changed');
    component.shippingValidityChange.subscribe(changed);
    component.validateShippingTab();
    expect(changed).toHaveBeenCalledWith(true);
  });

  it('reports invalid when a shipping address or ship via is missing', () => {
    spyOn(component, 'loadShipViaList');
    component.appTransactionsForViewDto.appTransactionContacts[1].contactAddressLine1 = null;
    component.ngOnChanges({});
    expect(component.enableSAveShipTo).toBeFalse();
    const changed = jasmine.createSpy('changed');
    component.shippingValidityChange.subscribe(changed);
    component.validateShippingTab();
    expect(changed).toHaveBeenCalledWith(false);
    component.enableSAveShipTo = true;
    component.appTransactionsForViewDto.shipViaId = null;
    component.validateShippingTab();
    expect(changed).toHaveBeenCalledWith(false);
  });

  it('revalidates when the only ship via is selected automatically', () => {
    Object.assign(component, {
      _appEntitiesServiceProxy: { getAllEntitiesByTypeCode: () => of([{ value: 12, code: 'GROUND' }]) }
    });
    spyOn(component, 'loadShipViaList').and.callThrough();
    component.appTransactionsForViewDto.shipViaId = null;
    const changed = jasmine.createSpy('changed');
    component.shippingValidityChange.subscribe(changed);
    component.ngOnChanges({});
    expect(component.appTransactionsForViewDto.shipViaId).toBe(12);
    expect(changed).toHaveBeenCalledWith(true);
  });
});
